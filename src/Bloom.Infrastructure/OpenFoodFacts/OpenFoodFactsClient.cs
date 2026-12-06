using System.Globalization;
using System.Net;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>
/// Open Food Facts over its public API: product by barcode (v2) and full-text search (the cgi search, which the
/// v2 API doesn't offer). Only the fields Bloom uses are asked for. Values come as numbers or strings depending on
/// who entered the product, so everything is parsed leniently and missing values stay null.
/// </summary>
public sealed class OpenFoodFactsClient(HttpClient http, IOptions<OpenFoodFactsOptions> options, ILogger<OpenFoodFactsClient> logger)
    : IFoodDatabase
{
    private const string Fields = "code,product_name,brands,nutriments,serving_quantity";
    private const decimal KilojoulesPerKcal = 4.184m;
    private const int MaxNameLength = 120;
    private const int MaxBrandLength = 80;

    public async Task<IReadOnlyList<FoodCandidate>> Search(string query, int limit, CancellationToken ct = default)
    {
        var url = $"{BaseUrl}/cgi/search.pl?search_terms={Uri.EscapeDataString(query)}&search_simple=1&action=process&json=1" +
                  $"&page_size={limit}&fields={Fields}";
        using var doc = await Get(url, ct);
        if (doc is null || !doc.RootElement.TryGetProperty("products", out var products) || products.ValueKind != JsonValueKind.Array)
            return [];
        return products.EnumerateArray().Select(Map).OfType<FoodCandidate>().Take(limit).ToList();
    }

    public async Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default)
    {
        using var doc = await Get($"{BaseUrl}/api/v2/product/{Uri.EscapeDataString(barcode)}?fields={Fields}", ct);
        if (doc is null) return null;
        var root = doc.RootElement;
        if (Number(root, "status") != 1 || !root.TryGetProperty("product", out var product)) return null;
        return Map(product) is { } found ? found with { Barcode = Text(product, "code") ?? barcode } : null;
    }

    private string BaseUrl => options.Value.BaseUrl.TrimEnd('/');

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
        var brand = Text(p, "brands")?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();

        return new FoodCandidate(
            code,
            Shorten(name, MaxNameLength),
            brand is null ? null : Shorten(brand, MaxBrandLength),
            new FoodCandidateNutrients(
                NonNegative(kcal),
                NonNegative(Number(n, "proteins_100g")),
                NonNegative(Number(n, "carbohydrates_100g")),
                NonNegative(Number(n, "fat_100g")),
                NonNegative(Number(n, "fiber_100g"))),
            Number(p, "serving_quantity") is > 0 and var grams ? grams : null);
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
