using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>
/// Reading the German BLS 4.0 download (#275). Fixtures/bls-sample.xlsx holds two real foods (Banane roh, Speisequark
/// Fettstufe) and one invented without values, with the real headers of the columns Bloom reads.
/// </summary>
public sealed class BlsDatasetTests
{
    private static List<GenericFood> Sample() =>
        [.. BlsDataset.Stream(Path.Combine(AppContext.BaseDirectory, "Fixtures", "bls-sample.xlsx"))];

    [Fact]
    public void Reads_foods_with_a_bls_id_the_english_name_and_the_german_one_for_search()
    {
        var quark = Sample().Single(f => f.Id == "bls:M713500");

        Assert.Equal("BLS", quark.Dataset);
        Assert.Equal("Quark 40 % fat in dry matter", quark.Name);
        Assert.Equal("Speisequark Fettstufe, 40 % Fett i. Tr.", quark.LocalName);
    }

    [Fact]
    public void Reads_the_core_values_per_100_g()
    {
        var banana = Sample().Single(f => f.Id == "bls:F503100");

        Assert.Equal((79m, 1.32m, 15.89m, 0.4m, 2m), (banana.Kcal!.Value, banana.ProteinG!.Value, banana.CarbsG!.Value, banana.FatG!.Value, banana.FibreG!.Value));
    }

    [Fact]
    public void Other_nutrients_are_in_the_catalogs_units_so_micrograms_become_milligrams()
    {
        var banana = Sample().Single(f => f.Id == "bls:F503100");

        Assert.Equal(6m, banana.Other["calcium"]);
        Assert.Equal(0.52m, banana.Other["sodium"]);
        Assert.Equal(0.26m, banana.Other["b6_pyridoxine"]);   // 255.13 µg
        Assert.Equal(0.1m, banana.Other["copper"]);           // 104 µg
        Assert.Equal(74.4m, banana.Other["water"]);
        Assert.Equal(0.07m, banana.Other["saturated"]);
    }

    [Fact]
    public void A_food_with_only_a_german_name_keeps_it_and_has_no_values()
    {
        var food = Sample().Single(f => f.Id == "bls:Z000001");

        Assert.Equal("Nur deutsch roh", food.Name);
        Assert.Null(food.LocalName);
        Assert.Null(food.Kcal);
        Assert.Empty(food.Other);
    }

    [Fact]
    public void Every_other_key_is_a_catalog_nutrient()
    {
        Assert.All(Sample().SelectMany(f => f.Other.Keys), key => Assert.True(Bloom.Domain.Nutrition.NutrientCatalog.IsOther(key), key));
    }
}
