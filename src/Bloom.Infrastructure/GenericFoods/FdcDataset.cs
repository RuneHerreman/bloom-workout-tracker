using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Domain.Nutrition.ValueObjects;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Reads a USDA FoodData Central download (public domain, https://fdc.nal.usda.gov/download-datasets): the JSON of
/// "Foundation Foods", "SR Legacy" or "Survey (FNDDS)" (ready-made drinks and dishes: "Coffee, Latte"), zipped or not. Keeps kcal, protein, carbs, fat and fibre per 100 g, every other
/// nutrient the catalog knows (<see cref="FdcNutrients"/>) and the portions.
/// </summary>
public static class FdcDataset
{
    public const string Dataset = "USDA";
    public const string IdPrefix = "usda:";

    /// <summary>The label of the survey foods (FNDDS): everyday drinks and dishes as people eat them (#277).</summary>
    public const string SurveyDataset = "FNDDS";
    private const decimal KilojoulesPerKcal = 4.184m;

    /// <summary>Energy in kcal, best first: as published, Atwater specific factors, Atwater general factors.</summary>
    private static readonly string[] KcalNumbers = ["208", "958", "957"];
    private static readonly string[] CarbNumbers = ["205", "205.2"];

    public static async Task<IReadOnlyList<GenericFood>> Read(string path, CancellationToken ct = default) =>
        Map(await ReadRaw(path, ct)).ToList();

    /// <summary>The survey foods (FNDDS) by their food code, which is what NHANES records.</summary>
    public static async Task<IReadOnlyDictionary<long, GenericFood>> ReadByFoodCode(string path, CancellationToken ct = default) =>
        (await ReadRaw(path, ct))
            .Select(f => (Code: long.TryParse(f.FoodCode?.ToString(), CultureInfo.InvariantCulture, out var code) ? code : 0, Food: Map(f, forMeals: true)))
            .Where(f => f.Code > 0 && f.Food is not null)
            .DistinctBy(f => f.Code)
            .ToDictionary(f => f.Code, f => f.Food!);

    /// <summary>
    /// The foods of a download one by one, without holding the whole file (SR Legacy is 205 MB of JSON): what the seeder
    /// uses inside the API's memory limit.
    /// </summary>
    public static async IAsyncEnumerable<GenericFood> Stream(string path, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct = default)
    {
        using var zip = path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase) ? ZipFile.OpenRead(path) : null;
        var source = zip is null
            ? File.OpenRead(path)
            : (zip.Entries.FirstOrDefault(e => e.FullName.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
               ?? throw new InvalidDataException($"{path} has no JSON file in it.")).Open();
        await using var json = new FdcArrayStream(source);
        await foreach (var food in JsonSerializer.DeserializeAsyncEnumerable<FdcFood>(json, cancellationToken: ct))
            if (food is not null && Map(food) is { } mapped) yield return mapped;
    }

    private static IEnumerable<GenericFood> Map(IEnumerable<FdcFood> foods) => foods.Select(f => Map(f)).OfType<GenericFood>().DistinctBy(f => f.Id);

    private static async Task<IEnumerable<FdcFood>> ReadRaw(string path, CancellationToken ct)
    {
        if (path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
        {
            using var zip = ZipFile.OpenRead(path);
            var entry = zip.Entries.FirstOrDefault(e => e.FullName.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                        ?? throw new InvalidDataException($"{path} has no JSON file in it.");
            await using var zipped = entry.Open();
            return await ReadRaw(zipped, ct);
        }
        await using var file = File.OpenRead(path);
        return await ReadRaw(file, ct);
    }

    public static async Task<IReadOnlyList<GenericFood>> Read(Stream json, CancellationToken ct = default) =>
        Map(await ReadRaw(json, ct)).ToList();

    private static async Task<IEnumerable<FdcFood>> ReadRaw(Stream json, CancellationToken ct)
    {
        // The top level is one property ("SRLegacyFoods", "FoundationFoods") holding the foods.
        var file = await JsonSerializer.DeserializeAsync<Dictionary<string, List<FdcFood>>>(json, cancellationToken: ct)
                   ?? throw new InvalidDataException("Not a FoodData Central JSON file.");
        return file.Values.SelectMany(foods => foods);
    }

    /// <param name="forMeals">Meal ideas look survey foods up by what people ate, so they keep every one as it is; search leaves out the
    /// "NS as to" variants, drops ", NFS" from names and reads the survey's own portion descriptions.</param>
    public static GenericFood? Map(FdcFood food, bool forMeals = false)
    {
        if (food.FdcId <= 0 || string.IsNullOrWhiteSpace(food.Description)) return null;
        var survey = !forMeals && food.DataType?.StartsWith("Survey", StringComparison.OrdinalIgnoreCase) == true;
        if (survey && food.Description.Contains("NS as to", StringComparison.Ordinal)) return null;
        var amounts = (food.FoodNutrients ?? [])
            .Where(n => n.Nutrient?.Number is not null && n.Amount is not null)
            .GroupBy(n => n.Nutrient!.Number!)
            .ToDictionary(g => g.Key, g => g.First().Amount!.Value);
        decimal? First(IEnumerable<string> numbers) =>
            numbers.Select(n => amounts.TryGetValue(n, out var v) ? v : (decimal?)null).FirstOrDefault(v => v is not null);

        var kcal = First(KcalNumbers) ?? (amounts.TryGetValue("268", out var kj) ? kj / KilojoulesPerKcal : null);
        return new GenericFood
        {
            Id = $"{IdPrefix}{food.FdcId.ToString(CultureInfo.InvariantCulture)}",
            Dataset = survey ? SurveyDataset : Dataset,
            Name = Shorten(survey ? WithoutNfs(food.Description.Trim()) : food.Description.Trim(), GenericFood.MaxNameLength),
            Kcal = Round(kcal),
            ProteinG = Round(First(["203"])),
            CarbsG = Round(First(CarbNumbers)),
            FatG = Round(First(["204"])),
            FibreG = Round(First(["291"])),
            Other = FdcNutrients.Read(amounts),
            Portions = (food.FoodPortions ?? [])
                .OrderBy(p => p.SequenceNumber ?? int.MaxValue)
                .Select(p => survey ? SurveyPortion(p) : Portion(p))
                .OfType<GenericFoodPortion>()
                .DistinctBy(p => p.Name)
                .ToList(),
        };
    }

    /// <summary>"Chocolate milk, NFS" is just "Chocolate milk": NFS is "not further specified".</summary>
    private static string WithoutNfs(string name) => name.EndsWith(", NFS", StringComparison.Ordinal) ? name[..^5] : name;

    /// <summary>
    /// A survey food's portions come as text ("1 cup (8 fl oz)", "1 small", "1 slice"; the modifier is only a code). Measures of
    /// weight and volume are left out (grams and ml are there already), so are "Quantity not specified" and areas.
    /// </summary>
    public static GenericFoodPortion? SurveyPortion(FdcPortion p)
    {
        if (p.GramWeight is not (> 0 and <= ServingSize.MaxGrams) || string.IsNullOrWhiteSpace(p.PortionDescription)) return null;
        var text = p.PortionDescription.Trim();
        var bracket = text.IndexOf('(', StringComparison.Ordinal);
        if (bracket > 0) text = text[..bracket].TrimEnd();
        var lower = text.ToLowerInvariant();
        if (lower.StartsWith("quantity", StringComparison.Ordinal) || lower.Contains(" yields", StringComparison.Ordinal)) return null;
        if (SurveyMeasures.Any(m => lower.StartsWith($"1 {m}", StringComparison.Ordinal))) return null;
        return new GenericFoodPortion(Shorten(text, ServingSize.MaxNameLength), Math.Round(p.GramWeight.Value, 1));
    }

    private static readonly string[] SurveyMeasures = ["fl oz", "oz", "cubic inch", "surface inch", "lb", "g ", "ml"];

    /// <summary>"1 medium (7" to 7-7/8" long)", "1 cup, chopped", "2 tablespoon"; null for RACC and unusable rows.</summary>
    public static GenericFoodPortion? Portion(FdcPortion p)
    {
        if (p.GramWeight is not (> 0 and <= ServingSize.MaxGrams)) return null;
        var unit = p.MeasureUnit?.Name?.Trim().ToLowerInvariant();
        if (unit == "racc") return null;
        if (unit is "undetermined" or "") unit = null;
        var modifier = string.IsNullOrWhiteSpace(p.Modifier) ? p.PortionDescription?.Trim() : p.Modifier.Trim();
        if (string.IsNullOrEmpty(modifier)) modifier = null;
        if (unit is null && modifier is null) return null;

        var amount = (p.Amount ?? p.Value ?? 1m).ToString("0.##", CultureInfo.InvariantCulture);
        var what = unit is null ? modifier! : modifier is null ? unit : $"{unit}, {modifier.ToLowerInvariant()}";
        var name = $"{amount} {what}";
        if (name.Length > ServingSize.MaxNameLength)
        {
            // "1 slice or ring (3" dia) with liquid" → "1 slice or ring"
            var cut = name.IndexOfAny(['(', ',']);
            name = cut > 0 ? name[..cut].TrimEnd() : name;
        }
        return new GenericFoodPortion(Shorten(name, ServingSize.MaxNameLength), Math.Round(p.GramWeight.Value, 1));
    }

    private static decimal? Round(decimal? value) => value is { } v and >= 0 ? Math.Round(v, 2) : null;

    private static string Shorten(string text, int max) => text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";

    public sealed record FdcFood(
        [property: JsonPropertyName("fdcId")] long FdcId,
        [property: JsonPropertyName("description")] string? Description,
        [property: JsonPropertyName("foodNutrients")] List<FdcFoodNutrient>? FoodNutrients,
        [property: JsonPropertyName("foodPortions")] List<FdcPortion>? FoodPortions,
        [property: JsonPropertyName("foodCode")] JsonElement? FoodCode = null,
        [property: JsonPropertyName("dataType")] string? DataType = null);

    public sealed record FdcFoodNutrient(
        [property: JsonPropertyName("nutrient")] FdcNutrient? Nutrient,
        [property: JsonPropertyName("amount")] decimal? Amount);

    public sealed record FdcNutrient([property: JsonPropertyName("number")] string? Number);

    public sealed record FdcPortion(
        [property: JsonPropertyName("amount")] decimal? Amount,
        [property: JsonPropertyName("value")] decimal? Value,
        [property: JsonPropertyName("measureUnit")] FdcUnit? MeasureUnit,
        [property: JsonPropertyName("modifier")] string? Modifier,
        [property: JsonPropertyName("portionDescription")] string? PortionDescription,
        [property: JsonPropertyName("gramWeight")] decimal? GramWeight,
        [property: JsonPropertyName("sequenceNumber")] int? SequenceNumber);

    public sealed record FdcUnit([property: JsonPropertyName("name")] string? Name);
}
