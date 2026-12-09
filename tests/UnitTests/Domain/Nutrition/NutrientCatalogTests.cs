using Bloom.Domain.Nutrition;

namespace UnitTests.Domain.Nutrition;

public sealed class NutrientCatalogTests
{
    /// <summary>
    /// Keys are stored with every food and entry: renaming or removing one orphans what's logged. Adding is fine (add it
    /// here too); changing this list otherwise needs a data migration.
    /// </summary>
    private static readonly string[] ReleasedKeys =
    [
        "energy", "carbs", "fibre", "starch", "sugars", "added_sugars", "sugar_alcohols",
        "fat", "saturated", "monounsaturated", "polyunsaturated", "omega_3", "omega_3_ala", "omega_3_epa", "omega_3_dha",
        "omega_6", "trans", "cholesterol",
        "protein", "cystine", "histidine", "isoleucine", "leucine", "lysine", "methionine", "phenylalanine", "threonine",
        "tryptophan", "tyrosine", "valine",
        "vitamin_a", "b1_thiamine", "b2_riboflavin", "b3_niacin", "b5_pantothenic_acid", "b6_pyridoxine", "b12_cobalamin",
        "folate", "vitamin_c", "vitamin_d", "vitamin_e", "vitamin_k",
        "calcium", "copper", "iron", "magnesium", "manganese", "phosphorus", "potassium", "selenium", "sodium", "zinc",
        "water", "caffeine", "alcohol",
    ];

    [Fact]
    public void Catalog_ShouldKeepEveryReleasedKey() =>
        Assert.Empty(ReleasedKeys.Except(NutrientCatalog.All.Select(n => n.Key)));

    [Fact]
    public void Catalog_Keys_ShouldBeUniqueSnakeCase()
    {
        var keys = NutrientCatalog.All.Select(n => n.Key).ToList();
        Assert.Equal(keys.Count, keys.Distinct(StringComparer.Ordinal).Count());
        Assert.All(keys, k => Assert.Matches("^[a-z][a-z0-9_]*$", k));
    }

    [Fact]
    public void Catalog_Parents_ShouldComeEarlierInTheSameGroup()
    {
        var index = NutrientCatalog.All.Select((n, i) => (n, i)).ToDictionary(p => p.n.Key, p => p.i);
        foreach (var n in NutrientCatalog.All.Where(n => n.Parent is not null))
        {
            var parent = NutrientCatalog.Find(n.Parent!);
            Assert.NotNull(parent);
            Assert.Equal(parent.Group, n.Group);
            Assert.True(index[parent.Key] < index[n.Key], $"{n.Key} shows before its parent {parent.Key}");
        }
    }

    [Fact]
    public void Catalog_CoreKeys_AreTheFieldsOfNutrients() =>
        Assert.Equal(["energy", "carbs", "fibre", "fat", "protein"], NutrientCatalog.All.Where(n => n.IsCore).Select(n => n.Key));
}
