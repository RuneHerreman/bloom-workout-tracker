using Bloom.Domain.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>Ciqual's constituent codes for the catalog's nutrients; its amounts per 100 g are already in the catalog's units.</summary>
public static class CiqualNutrients
{
    public const int Kcal = 328;        // EU Regulation 1169/2011
    public const int KcalJones = 333;   // N x Jones' factor, with fibres
    public const int Protein = 25000;
    public const int ProteinCrude = 25003;   // N x 6.25
    public const int Carbs = 31000;
    public const int Fat = 40000;
    public const int Fibre = 34100;

    private static readonly (string Key, int[] Codes)[] Map =
    [
        ("starch", [33110]), ("sugars", [32000]), ("sugar_alcohols", [34000]),
        ("saturated", [40302]), ("monounsaturated", [40303]), ("polyunsaturated", [40304]),
        ("omega_3_ala", [41833]), ("omega_3_epa", [42053]), ("omega_3_dha", [42263]), ("omega_6", [41826]),
        ("cholesterol", [75100]),
        ("vitamin_a", [51104]), ("b1_thiamine", [56100]), ("b2_riboflavin", [56200]), ("b3_niacin", [56310]),
        ("b5_pantothenic_acid", [56400]), ("b6_pyridoxine", [56500]), ("b12_cobalamin", [56600]),
        ("folate", [56702, 56700]),   // DFE; else total folates
        ("vitamin_c", [55100]), ("vitamin_d", [52100]), ("vitamin_e", [53100, 71010]), ("vitamin_k", [54101]),
        ("calcium", [10200]), ("iron", [10260]), ("magnesium", [10120]), ("phosphorus", [10150]), ("potassium", [10190]),
        ("sodium", [10110]), ("zinc", [10300]), ("copper", [10290]), ("manganese", [10251]), ("selenium", [10340]),
        ("water", [400]), ("alcohol", [60000]),
    ];

    /// <summary>Every constituent worth keeping, so the 250,000-value composition file isn't held whole.</summary>
    public static readonly HashSet<int> Wanted =
        [Kcal, KcalJones, Protein, ProteinCrude, Carbs, Fat, Fibre, .. Map.SelectMany(m => m.Codes)];

    public static Dictionary<string, decimal> Read(IReadOnlyDictionary<int, decimal> amounts)
    {
        var found = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var (key, codes) in Map)
            if (codes.Select(c => amounts.TryGetValue(c, out var v) ? v : (decimal?)null).FirstOrDefault(v => v is not null) is { } value
                && NutrientCatalog.IsOther(key))
                found[key] = Math.Round(value, 2);
        return found;
    }
}
