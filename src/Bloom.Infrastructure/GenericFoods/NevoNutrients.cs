using Bloom.Domain.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>NEVO's nutrient codes for the catalog's nutrients; its amounts per 100 g are already in the catalog's units.</summary>
public static class NevoNutrients
{
    private static readonly (string Key, string Code)[] Map =
    [
        ("starch", "STARCH"), ("sugars", "SUGAR"), ("sugar_alcohols", "POLYL"),
        ("saturated", "FASAT"), ("monounsaturated", "FAMSCIS"), ("polyunsaturated", "FAPU"), ("trans", "FATRS"),
        ("omega_3", "FAPUN3"), ("omega_3_ala", "F18:3CN3"), ("omega_3_epa", "F20:5CN3"), ("omega_3_dha", "F22:6CN3"),
        ("omega_6", "FAPUN6"), ("cholesterol", "CHORL"), ("tryptophan", "TRP"),
        ("vitamin_a", "VITA_RAE"), ("b1_thiamine", "THIA"), ("b2_riboflavin", "RIBF"), ("b3_niacin", "NIA"),
        ("b6_pyridoxine", "VITB6"), ("b12_cobalamin", "VITB12"), ("folate", "FOL"),
        ("vitamin_c", "VITC"), ("vitamin_d", "VITD"), ("vitamin_e", "VITE"), ("vitamin_k", "VITK"),
        ("calcium", "CA"), ("iron", "FE"), ("magnesium", "MG"), ("phosphorus", "P"), ("potassium", "K"),
        ("sodium", "NA"), ("zinc", "ZN"), ("copper", "CU"), ("selenium", "SE"),
        ("water", "WATER"), ("alcohol", "ALC"),
    ];

    public static Dictionary<string, decimal> Read(IReadOnlyDictionary<string, decimal> amounts)
    {
        var found = new Dictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var (key, code) in Map)
            if (amounts.TryGetValue(code, out var value) && NutrientCatalog.IsOther(key))
                found[key] = Math.Round(value, 2);
        return found;
    }
}
