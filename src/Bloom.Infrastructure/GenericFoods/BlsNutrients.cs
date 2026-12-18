using Bloom.Domain.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// BLS nutrient codes for the catalog's nutrients. BLS gives vitamin B6, copper and manganese in µg where the catalog has
/// mg, so those are divided; everything else is already in the catalog's unit (g, mg, µg per 100 g).
/// </summary>
public static class BlsNutrients
{
    private static readonly (string Key, string Code, decimal Divisor)[] Map =
    [
        ("starch", "STARCH", 1), ("sugars", "SUGAR", 1), ("sugar_alcohols", "POLYL", 1),
        ("saturated", "FASAT", 1), ("monounsaturated", "FAMS", 1), ("polyunsaturated", "FAPU", 1),
        ("omega_3", "FAPUN3", 1), ("omega_3_ala", "F18:3CN3", 1), ("omega_3_epa", "F20:5CN3", 1), ("omega_3_dha", "F22:6CN3", 1),
        ("omega_6", "FAPUN6", 1), ("cholesterol", "CHORL", 1),
        ("tryptophan", "TRP", 1), ("threonine", "THR", 1), ("isoleucine", "ILE", 1), ("leucine", "LEU", 1), ("lysine", "LYS", 1),
        ("methionine", "MET", 1), ("cystine", "CYSTE", 1), ("phenylalanine", "PHE", 1), ("tyrosine", "TYR", 1), ("valine", "VAL", 1),
        ("histidine", "HIS", 1),
        ("vitamin_a", "VITAA", 1),   // RAE
        ("b1_thiamine", "THIA", 1), ("b2_riboflavin", "RIBF", 1), ("b3_niacin", "NIA", 1), ("b5_pantothenic_acid", "PANTAC", 1),
        ("b6_pyridoxine", "VITB6", 1000), ("b12_cobalamin", "VITB12", 1), ("folate", "FOL", 1),
        ("vitamin_c", "VITC", 1), ("vitamin_d", "VITD", 1), ("vitamin_e", "VITE", 1), ("vitamin_k", "VITK", 1),
        ("calcium", "CA", 1), ("iron", "FE", 1), ("magnesium", "MG", 1), ("phosphorus", "P", 1), ("potassium", "K", 1),
        ("sodium", "NA", 1), ("zinc", "ZN", 1), ("copper", "CU", 1000), ("manganese", "MN", 1000),
        ("water", "WATER", 1), ("alcohol", "ALC", 1),
    ];

    /// <summary>The catalog's other nutrients among a food's amounts (BLS code → amount per 100 g).</summary>
    public static Dictionary<string, decimal> Read(IReadOnlyDictionary<string, decimal> amounts)
    {
        var found = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var (key, code, divisor) in Map)
            if (amounts.TryGetValue(code, out var value) && value >= 0 && NutrientCatalog.IsOther(key))
                found[key] = Math.Round(value / divisor, 2);
        return found;
    }
}
