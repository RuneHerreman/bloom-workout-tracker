namespace Bloom.Domain.Nutrition;

public enum NutrientUnit { Kcal, G, Mg, Ug }

public enum NutrientGroup { Energy, Carbs, Fat, Protein, Vitamins, Minerals, Other }

/// <summary>
/// One nutrient Bloom can log. <see cref="Key"/> is stored and sent over the API, so it never changes once released;
/// <see cref="Parent"/> gives the breakdown tree (sugars under carbs, omega-3 under polyunsaturated) for display only:
/// labels don't add up, so nothing is summed along it.
/// </summary>
public sealed record Nutrient(string Key, string Name, NutrientUnit Unit, NutrientGroup Group, string? Parent = null)
{
    /// <summary>Energy, protein, carbs, fat and fibre: fields of <see cref="ValueObjects.Nutrients"/>, not in its map.</summary>
    public bool IsCore => NutrientCatalog.CoreKeys.Contains(Key);
}

/// <summary>
/// Every nutrient Bloom knows, in display order: MacroFactor's list. Adding one is a line here plus its mapping from each
/// food source; renaming or removing a key would orphan stored values (a test pins the keys).
/// </summary>
public static class NutrientCatalog
{
    public const string Energy = "energy";
    public const string Protein = "protein";
    public const string Carbs = "carbs";
    public const string Fat = "fat";
    public const string Fibre = "fibre";
    public const string Water = "water";

    public static readonly IReadOnlySet<string> CoreKeys = new HashSet<string>(StringComparer.Ordinal) { Energy, Protein, Carbs, Fat, Fibre };

    public static readonly IReadOnlyList<Nutrient> All =
    [
        new(Energy, "Energy", NutrientUnit.Kcal, NutrientGroup.Energy),

        new(Carbs, "Carbs", NutrientUnit.G, NutrientGroup.Carbs),
        new(Fibre, "Fibre", NutrientUnit.G, NutrientGroup.Carbs, Carbs),
        new("starch", "Starch", NutrientUnit.G, NutrientGroup.Carbs, Carbs),
        new("sugars", "Sugars", NutrientUnit.G, NutrientGroup.Carbs, Carbs),
        new("added_sugars", "Added sugars", NutrientUnit.G, NutrientGroup.Carbs, "sugars"),
        new("sugar_alcohols", "Sugar alcohols", NutrientUnit.G, NutrientGroup.Carbs, Carbs),

        new(Fat, "Fat", NutrientUnit.G, NutrientGroup.Fat),
        new("saturated", "Saturated", NutrientUnit.G, NutrientGroup.Fat, Fat),
        new("monounsaturated", "Monounsaturated", NutrientUnit.G, NutrientGroup.Fat, Fat),
        new("polyunsaturated", "Polyunsaturated", NutrientUnit.G, NutrientGroup.Fat, Fat),
        new("omega_3", "Omega-3", NutrientUnit.G, NutrientGroup.Fat, "polyunsaturated"),
        new("omega_3_ala", "Omega-3 ALA", NutrientUnit.G, NutrientGroup.Fat, "omega_3"),
        new("omega_3_epa", "Omega-3 EPA", NutrientUnit.G, NutrientGroup.Fat, "omega_3"),
        new("omega_3_dha", "Omega-3 DHA", NutrientUnit.G, NutrientGroup.Fat, "omega_3"),
        new("omega_6", "Omega-6", NutrientUnit.G, NutrientGroup.Fat, "polyunsaturated"),
        new("trans", "Trans fat", NutrientUnit.G, NutrientGroup.Fat, Fat),
        new("cholesterol", "Cholesterol", NutrientUnit.Mg, NutrientGroup.Fat),

        new(Protein, "Protein", NutrientUnit.G, NutrientGroup.Protein),
        new("cystine", "Cystine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("histidine", "Histidine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("isoleucine", "Isoleucine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("leucine", "Leucine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("lysine", "Lysine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("methionine", "Methionine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("phenylalanine", "Phenylalanine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("threonine", "Threonine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("tryptophan", "Tryptophan", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("tyrosine", "Tyrosine", NutrientUnit.G, NutrientGroup.Protein, Protein),
        new("valine", "Valine", NutrientUnit.G, NutrientGroup.Protein, Protein),

        new("vitamin_a", "Vitamin A", NutrientUnit.Ug, NutrientGroup.Vitamins),
        new("b1_thiamine", "B1, thiamine", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("b2_riboflavin", "B2, riboflavin", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("b3_niacin", "B3, niacin", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("b5_pantothenic_acid", "B5, pantothenic acid", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("b6_pyridoxine", "B6, pyridoxine", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("b12_cobalamin", "B12, cobalamin", NutrientUnit.Ug, NutrientGroup.Vitamins),
        new("folate", "Folate", NutrientUnit.Ug, NutrientGroup.Vitamins),
        new("vitamin_c", "Vitamin C", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("vitamin_d", "Vitamin D", NutrientUnit.Ug, NutrientGroup.Vitamins),
        new("vitamin_e", "Vitamin E", NutrientUnit.Mg, NutrientGroup.Vitamins),
        new("vitamin_k", "Vitamin K", NutrientUnit.Ug, NutrientGroup.Vitamins),

        new("calcium", "Calcium", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("copper", "Copper", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("iron", "Iron", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("magnesium", "Magnesium", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("manganese", "Manganese", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("phosphorus", "Phosphorus", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("potassium", "Potassium", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("selenium", "Selenium", NutrientUnit.Ug, NutrientGroup.Minerals),
        new("sodium", "Sodium", NutrientUnit.Mg, NutrientGroup.Minerals),
        new("zinc", "Zinc", NutrientUnit.Mg, NutrientGroup.Minerals),

        new(Water, "Water", NutrientUnit.G, NutrientGroup.Other),
        new("caffeine", "Caffeine", NutrientUnit.Mg, NutrientGroup.Other),
        new("alcohol", "Alcohol", NutrientUnit.G, NutrientGroup.Other),
    ];

    private static readonly Dictionary<string, Nutrient> ByKey = All.ToDictionary(n => n.Key, StringComparer.Ordinal);

    public static Nutrient? Find(string key) => ByKey.GetValueOrDefault(key);

    /// <summary>A nutrient that goes in <see cref="ValueObjects.Nutrients.Other"/>: known and not one of the fields.</summary>
    public static bool IsOther(string key) => ByKey.ContainsKey(key) && !CoreKeys.Contains(key);
}
