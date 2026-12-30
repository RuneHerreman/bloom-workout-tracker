using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>
/// Open Food Facts over its public APIs: product by barcode (v2 on world.openfoodfacts.org) and full-text search
/// (Search-a-licious on search.openfoodfacts.org). Only the fields Bloom uses are asked for. Values come as numbers or
/// strings depending on who entered the product, so everything is parsed leniently and missing values stay null.
/// </summary>
public sealed partial class OpenFoodFactsClient(HttpClient http, IOptions<OpenFoodFactsOptions> options, ILogger<OpenFoodFactsClient> logger)
    : IFoodDatabase
{
    private const string Fields = "code,product_name,brands,nutriments,serving_quantity,serving_size,quantity,product_quantity";
    /// <summary>What ranking and removing duplicates need besides; the names per language are added to these.</summary>
    private const string SearchFields = Fields + ",countries,unique_scans_n";
    /// <summary>One product fills many places, so more are asked for than shown.</summary>
    private const int DuplicatesFactor = 3;
    private const int MaxPageSize = 100;
    private const decimal KilojoulesPerKcal = 4.184m;
    private const int MaxNameLength = 120;
    private const int MaxBrandLength = 80;
    /// <summary>Longer queries are searched as typed only: the brand guesses grow with every word.</summary>
    private const int MaxBrandSplitWords = 6;

    public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default)
    {
        var q = SearchQuery(query);
        if (q.Length == 0) return new FoodSearchResult([]);
        var languages = options.Value.SearchLanguages.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var names = languages.Select(l => $"product_name_{l}").ToList();
        var fields = string.Join(',', names.Prepend(SearchFields));
        var pageSize = Math.Min(limit * DuplicatesFactor, Math.Max(limit, MaxPageSize));
        // Countries the user picked replace the server's; the list is checked again here because the tags go into the query.
        // Sorted, so the same choice asks the same question whatever the order it was ticked in.
        var picked = (countries ?? []).Where(FoodRegions.IsKnown).Distinct().Order(StringComparer.Ordinal).ToList();
        IReadOnlyList<string> home = picked.Count > 0 ? picked : [options.Value.HomeCountry.Trim()];
        var nearby = picked.Count > 0 ? FoodRegions.NearbyTo(picked) : options.Value.NearbyCountries.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var local = NearFirst(q, home, nearby);
        var url = $"{options.Value.SearchUrl.TrimEnd('/')}/search?q={Uri.EscapeDataString(local)}"
                  + $"&langs={Uri.EscapeDataString(options.Value.SearchLanguages)}&page_size={pageSize}&fields={fields}";
        using var doc = await Get(url, ct);
        if (doc is null || !doc.RootElement.TryGetProperty("hits", out var hits) || hits.ValueKind != JsonValueKind.Array)
            return new FoodSearchResult([]);
        var found = hits.EnumerateArray().Select(h => Hit(h, names)).OfType<OffHit>().ToList();
        return new FoodSearchResult(OffResults.Best(query, found, home).Take(limit).ToList());
    }

    private static OffHit? Hit(JsonElement p, IEnumerable<string> names) => Map(p) is not { } food ? null : new OffHit(
        food,
        Texts(p, "brands").Select(Untagged).ToList(),
        names.Prepend("product_name").Select(n => Text(p, n)).OfType<string>().ToList(),
        Texts(p, "countries"),
        (int)Math.Clamp(Number(p, "unique_scans_n") ?? 0, 0, int.MaxValue));

    private static List<string> Texts(JsonElement p, string name) =>
        p.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array
            ? v.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).ToList()
            : Text(p, name) is { } text ? [.. text.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)] : [];

    /// <summary>A brand without its tag's language: "xx:albert-heijn" is "albert-heijn".</summary>
    private static string Untagged(string brand) =>
        brand.Length > 3 && brand[2] == ':' && brand[..2].All(char.IsAsciiLetterLower) ? brand[3..] : brand;

    /// <summary>
    /// The query with products sold in the home countries scoring higher, and those sold nearby a bit higher. Nothing is
    /// left out: every product has a code. The boost stays under <see cref="ExactBoost"/>'s effect, so an exact match
    /// from elsewhere still beats a typo-tolerant one from home.
    /// </summary>
    /// <remarks>
    /// A tag scores by how rare it is, so of several home countries the one with the fewest products would win, and a
    /// product sold in two would count twice. With more than one, each is a wildcard (a fixed score) that leaves out the
    /// countries before it: every product counts once. The boost sits on the country: the search ignores one on a group.
    /// </remarks>
    public static string NearFirst(string query, IReadOnlyList<string> home, IEnumerable<string> nearby)
    {
        var near = nearby.Where(c => CountryTag().IsMatch(c)).Select(c => $"countries:\"{c}\"").ToList();
        var homes = home.Where(c => CountryTag().IsMatch(c)).ToList();
        var boosts = homes.Count == 1
            ? [$"countries:\"{homes[0]}\"^{HomeBoost}"]
            : homes.Select((c, i) => i == 0 ? $"{Sold(c)}^{SharedHomeBoost}"
                : $"({Sold(c)}^{SharedHomeBoost}{string.Concat(homes.Take(i).Select(before => $" AND NOT {Sold(before)}"))})").ToList();
        if (near.Count > 0) boosts.Add($"({string.Join(" OR ", near)})");
        return boosts.Count == 0 ? query : $"({query}) AND ({string.Join(" OR ", boosts)} OR code:*)";

        static string Sold(string country) => $"countries:{country.Replace(":", "\\:", StringComparison.Ordinal)}*";
    }

    private const int HomeBoost = 4;
    /// <summary>The fixed score of each of several home countries; about what one gets from its rarity and <see cref="HomeBoost"/>.</summary>
    private const int SharedHomeBoost = 20;

    [GeneratedRegex("^[a-z]{2}:[a-z-]+$")]
    private static partial Regex CountryTag();

    public async Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default)
    {
        using var doc = await Get($"{BaseUrl}/api/v2/product/{Uri.EscapeDataString(barcode)}?fields={Fields}", ct);
        if (doc is null) return null;
        var root = doc.RootElement;
        if (Number(root, "status") != 1 || !root.TryGetProperty("product", out var product)) return null;
        return Map(product) is { } found ? found with { ExternalId = Text(product, "code") ?? barcode } : null;
    }

    private string BaseUrl => options.Value.BaseUrl.TrimEnd('/');

    /// <summary>
    /// The query for Search-a-licious. Its text search doesn't look at brands, which are tags ("xx:albert-heijn"), so
    /// "skyr albert heijn" would find nothing. Besides the words as typed, it also tries the leading or trailing words
    /// as the brand: (skyr albert heijn) OR ((skyr) AND brands:"xx:albert-heijn") OR ((albert heijn) AND brands:"xx:skyr")…
    /// Every AND sits in brackets: mixed AND/OR without them is a 400. Only letters and digits get through, so nothing
    /// typed can change the query's syntax.
    /// Typos are forgiven ("skur labert heijn", "colruit"): the same query again with every word and brand fuzzy, under
    /// the exact one boosted, so what you typed right still comes first.
    /// </summary>
    public static string SearchQuery(string query)
    {
        var words = Words(query);
        if (words.Count == 0) return "";
        return $"({Clauses(words, fuzzy: false)})^{ExactBoost} OR ({Clauses(words, fuzzy: true)})";
    }

    private const int ExactBoost = 4;

    /// <summary>
    /// Edits a word may be off by: none under 4 letters (too many short words are one letter apart), one up to 7, then two.
    /// The suffix is Lucene's fuzzy marker ("skur~1"); on a quoted brand tag it works the same.
    /// </summary>
    public static string Fuzz(string word) => word.Length < 4 ? "" : word.Length < 8 ? "~1" : "~2";

    private static string Clauses(List<string> words, bool fuzzy)
    {
        var clauses = new List<string> { Text(words) };
        if (words.Count <= MaxBrandSplitWords)
        {
            clauses.Add(Brand(words));
            for (var k = 1; k < words.Count; k++)
            {
                clauses.Add($"({Text(words[..^k])} AND {Brand(words[^k..])})");
                clauses.Add($"({Text(words[k..])} AND {Brand(words[..k])})");
            }
        }
        return string.Join(" OR ", clauses.Where(c => !c.Contains("()", StringComparison.Ordinal)).Distinct());

        // A lone and/or/not would read as an operator in the text; in a brand ("Côte d'Or") it's just a word.
        string Text(List<string> textWords) =>
            $"({string.Join(' ', textWords.Where(w => w is not ("and" or "or" or "not")).Select(w => fuzzy ? w + Fuzz(w) : w))})";
        string Brand(List<string> brandWords)
        {
            var slug = Slug(brandWords);
            return $"brands:\"xx:{slug}\"{(fuzzy ? Fuzz(slug) : "")}";
        }
    }

    /// <summary>The runs of letters and digits, lower case. Lucene's operators and quotes fall away.</summary>
    private static List<string> Words(string text)
    {
        var words = new List<string>();
        var word = new StringBuilder();
        foreach (var c in text.ToLowerInvariant().Append(' '))
        {
            if (char.IsLetterOrDigit(c)) { word.Append(c); continue; }
            if (word.Length == 0) continue;
            words.Add(word.ToString());
            word.Clear();
        }
        return words;
    }

    /// <summary>A brand as Open Food Facts tags it: "Côte d'Or" is "cote-d-or".</summary>
    private static string Slug(IEnumerable<string> words)
    {
        var plain = new StringBuilder();
        foreach (var c in string.Join('-', words).Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) plain.Append(c);
        return plain.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>The parsed response; null for "not found". Anything else that goes wrong means the service is unavailable.</summary>
    private async Task<JsonDocument?> Get(string url, CancellationToken ct)
    {
        if (!options.Value.Enabled)
            throw new FoodDatabaseUnavailableException("Open Food Facts is switched off.");

        try
        {
            using var response = await http.GetAsync(url, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) return null;
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Open Food Facts answered {Status}", (int)response.StatusCode);
                throw new FoodDatabaseUnavailableException($"Open Food Facts answered {(int)response.StatusCode}.");
            }
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            return await JsonDocument.ParseAsync(body, cancellationToken: ct);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException
                                      || (e is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning(e, "Open Food Facts couldn't be reached");
            throw new FoodDatabaseUnavailableException("Open Food Facts couldn't be reached.", e);
        }
    }

    private static FoodCandidate? Map(JsonElement p)
    {
        var code = Text(p, "code");
        var name = Text(p, "product_name");
        if (code is null || name is null || !code.All(char.IsAsciiDigit)) return null;

        var n = p.TryGetProperty("nutriments", out var nutriments) && nutriments.ValueKind == JsonValueKind.Object ? nutriments : default;
        var kcal = Number(n, "energy-kcal_100g") ?? (Number(n, "energy_100g") is { } kj ? Math.Round(kj / KilojoulesPerKcal, 1) : null);
        var brand = FirstBrand(p);

        return new FoodCandidate(
            code,
            Shorten(name, MaxNameLength),
            brand is null ? null : Shorten(brand, MaxBrandLength),
            LabelCheck.Corrected(new FoodCandidateNutrients(
                NonNegative(kcal),
                NonNegative(Number(n, "proteins_100g")),
                NonNegative(Number(n, "carbohydrates_100g")),
                NonNegative(Number(n, "fat_100g")),
                NonNegative(Number(n, "fiber_100g")),
                OffNutrients.Read(n, Number))),
            ServingGrams: null,
            Portions: OffServings.Read(name, Text(p, "serving_size"), Number(p, "serving_quantity"), Text(p, "quantity"), Number(p, "product_quantity")) is { Count: > 0 } portions
                ? portions
                : null);
    }

    /// <summary>
    /// The first brand. The product API sends "Ferrero, Nutella"; search sends tags like ["xx:nutella"], where the
    /// prefix is a language code.
    /// </summary>
    private static string? FirstBrand(JsonElement p)
    {
        if (!p.TryGetProperty("brands", out var brands)) return null;
        var first = brands.ValueKind switch
        {
            JsonValueKind.String => brands.GetString()?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault(),
            JsonValueKind.Array => brands.EnumerateArray().Where(b => b.ValueKind == JsonValueKind.String).Select(b => b.GetString()).FirstOrDefault(),
            _ => null,
        };
        if (string.IsNullOrWhiteSpace(first)) return null;
        var colon = first.IndexOf(':', StringComparison.Ordinal);
        if (colon is not 2 || !first[..2].All(char.IsAsciiLetterLower)) return first.Trim();
        // A tag: "albert-heijn" reads as "Albert Heijn"; one typed with capitals ("BONI") is kept as it was.
        var tag = first[3..].Trim();
        if (tag.Any(char.IsUpper)) return tag;
        var name = string.Join(' ', tag.Split('-', StringSplitOptions.RemoveEmptyEntries).Select(w => char.ToUpperInvariant(w[0]) + w[1..]));
        return name.Length == 0 ? null : name;
    }

    private static string? Text(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(v.GetString())
            ? v.GetString()!.Trim()
            : null;

    private static decimal? Number(JsonElement e, string name)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var v)) return null;
        if (v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d)) return d;
        if (v.ValueKind == JsonValueKind.String
            && decimal.TryParse(v.GetString()?.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var s))
            return s;
        return null;
    }

    private static decimal? NonNegative(decimal? v) => v is >= 0 ? Math.Round(v.Value, 1) : null;

    private static string Shorten(string text, int max) => text.Length <= max ? text : text[..max].TrimEnd();
}
