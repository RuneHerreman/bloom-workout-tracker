using System.Text.Json;
using Bloom.Domain.Nutrition;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>
/// Open Food Facts' nutriment names for the catalog's nutrients. OFF stores every <c>_100g</c> value in grams (energy
/// aside, and alcohol in % vol), so each entry says what to multiply by to reach the catalog's unit.
/// </summary>
internal static class OffNutrients
{
    private const decimal Mg = 1_000m;
    private const decimal Ug = 1_000_000m;
    /// <summary>Ethanol weighs 0.789 g/ml: % vol per 100 ml is close enough to grams per 100 g for drinks.</summary>
    private const decimal AlcoholGramsPerPercent = 0.789m;
    /// <summary>EU labels give salt; sodium is salt ÷ 2.5.</summary>
    private const decimal SaltPerSodium = 2.5m;

    private static readonly (string Key, string[] OffNames, decimal Factor)[] Map =
    [
        ("starch", ["starch"], 1),
        ("sugars", ["sugars"], 1),
        ("added_sugars", ["added-sugars"], 1),
        ("sugar_alcohols", ["polyols"], 1),
        ("saturated", ["saturated-fat"], 1),
        ("monounsaturated", ["monounsaturated-fat"], 1),
        ("polyunsaturated", ["polyunsaturated-fat"], 1),
        ("omega_3", ["omega-3-fat"], 1),
        ("omega_3_ala", ["alpha-linolenic-acid"], 1),
        ("omega_3_epa", ["eicosapentaenoic-acid"], 1),
        ("omega_3_dha", ["docosahexaenoic-acid"], 1),
        ("omega_6", ["omega-6-fat"], 1),
        ("trans", ["trans-fat"], 1),
        ("cholesterol", ["cholesterol"], Mg),
        ("vitamin_a", ["vitamin-a"], Ug),
        ("b1_thiamine", ["vitamin-b1"], Mg),
        ("b2_riboflavin", ["vitamin-b2"], Mg),
        ("b3_niacin", ["vitamin-pp"], Mg),
        ("b5_pantothenic_acid", ["pantothenic-acid"], Mg),
        ("b6_pyridoxine", ["vitamin-b6"], Mg),
        ("b12_cobalamin", ["vitamin-b12"], Ug),
        ("folate", ["vitamin-b9", "folates"], Ug),
        ("vitamin_c", ["vitamin-c"], Mg),
        ("vitamin_d", ["vitamin-d"], Ug),
        ("vitamin_e", ["vitamin-e"], Mg),
        ("vitamin_k", ["vitamin-k", "phylloquinone"], Ug),
        ("calcium", ["calcium"], Mg),
        ("copper", ["copper"], Mg),
        ("iron", ["iron"], Mg),
        ("magnesium", ["magnesium"], Mg),
        ("manganese", ["manganese"], Mg),
        ("phosphorus", ["phosphorus"], Mg),
        ("potassium", ["potassium"], Mg),
        ("selenium", ["selenium"], Ug),
        ("zinc", ["zinc"], Mg),
        ("water", ["water"], 1),
        ("caffeine", ["caffeine"], Mg),
        ("alcohol", ["alcohol"], AlcoholGramsPerPercent),
    ];

    /// <summary>The catalog's other nutrients found in a product's <c>nutriments</c>, per 100 g.</summary>
    public static Dictionary<string, decimal> Read(JsonElement nutriments, Func<JsonElement, string, decimal?> number)
    {
        var found = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var (key, names, factor) in Map)
        {
            var grams = names.Select(name => number(nutriments, $"{name}_100g")).FirstOrDefault(v => v is not null);
            if (Usable(grams) is { } v) found[key] = v * factor;
        }
        // Sodium as given, else worked out from salt (what EU labels list).
        var sodium = Usable(number(nutriments, "sodium_100g")) ?? Usable(number(nutriments, "salt_100g")) / SaltPerSodium;
        if (sodium is { } na) found["sodium"] = na * Mg;
        return found.Where(p => NutrientCatalog.IsOther(p.Key)).ToDictionary(p => p.Key, p => Math.Round(p.Value, 2), StringComparer.Ordinal);
    }

    /// <summary>A value that can be per 100 g: not negative and at most 100 g (OFF has the odd unit typed in kg or %).</summary>
    private static decimal? Usable(decimal? grams) => grams is >= 0 and <= 100 ? grams : null;
}
