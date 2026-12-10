using Bloom.Domain.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// FoodData Central's nutrient numbers for the catalog's nutrients. FDC amounts per 100 g are already in the catalog's
/// unit (g, mg, µg), so only the number is mapped; where FDC has several, the first one found wins.
/// </summary>
public static class FdcNutrients
{
    private static readonly (string Key, string[] Numbers)[] Map =
    [
        ("starch", ["209"]),
        ("sugars", ["269", "269.3"]),
        ("added_sugars", ["539"]),
        ("saturated", ["606"]),
        ("monounsaturated", ["645"]),
        ("polyunsaturated", ["646"]),
        ("omega_3_ala", ["851", "619"]),   // 18:3 n-3 c,c,c; else 18:3 undifferentiated
        ("omega_3_epa", ["629"]),          // 20:5 n-3
        ("omega_3_dha", ["621"]),          // 22:6 n-3
        ("omega_6", ["675", "618"]),       // 18:2 n-6 c,c (linoleic acid); else 18:2 undifferentiated
        ("trans", ["605"]),
        ("cholesterol", ["601"]),
        ("tryptophan", ["501"]),
        ("threonine", ["502"]),
        ("isoleucine", ["503"]),
        ("leucine", ["504"]),
        ("lysine", ["505"]),
        ("methionine", ["506"]),
        ("cystine", ["507"]),
        ("phenylalanine", ["508"]),
        ("tyrosine", ["509"]),
        ("valine", ["510"]),
        ("histidine", ["512"]),
        ("vitamin_a", ["320"]),            // RAE
        ("b1_thiamine", ["404"]),
        ("b2_riboflavin", ["405"]),
        ("b3_niacin", ["406"]),
        ("b5_pantothenic_acid", ["410"]),
        ("b6_pyridoxine", ["415"]),
        ("b12_cobalamin", ["418"]),
        ("folate", ["435", "417"]),        // DFE; else total folate
        ("vitamin_c", ["401"]),
        ("vitamin_d", ["328"]),            // D2 + D3
        ("vitamin_e", ["323"]),            // alpha-tocopherol
        ("vitamin_k", ["430"]),            // phylloquinone
        ("calcium", ["301"]),
        ("iron", ["303"]),
        ("magnesium", ["304"]),
        ("phosphorus", ["305"]),
        ("potassium", ["306"]),
        ("sodium", ["307"]),
        ("zinc", ["309"]),
        ("copper", ["312"]),
        ("manganese", ["315"]),
        ("selenium", ["317"]),
        ("water", ["255"]),
        ("caffeine", ["262"]),
        ("alcohol", ["221"]),
    ];

    /// <summary>Omega-3 isn't published as a total: ALA, EPA, DPA and DHA together, when any of them is known.</summary>
    private static readonly string[] Omega3Numbers = ["851", "629", "631", "621"];

    /// <summary>The catalog's other nutrients among a food's amounts (nutrient number → amount per 100 g).</summary>
    public static Dictionary<string, decimal> Read(IReadOnlyDictionary<string, decimal> amounts)
    {
        var found = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var (key, numbers) in Map)
        {
            var value = numbers.Select(n => amounts.TryGetValue(n, out var v) ? v : (decimal?)null).FirstOrDefault(v => v is not null);
            if (value is >= 0) found[key] = Math.Round(value.Value, 2);
        }
        var omega3 = Omega3Numbers.Select(n => amounts.TryGetValue(n, out var v) ? v : (decimal?)null).Where(v => v is >= 0).ToList();
        if (omega3.Count > 0) found["omega_3"] = Math.Round(omega3.Sum()!.Value, 2);
        return found.Where(p => NutrientCatalog.IsOther(p.Key)).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal);
    }
}
