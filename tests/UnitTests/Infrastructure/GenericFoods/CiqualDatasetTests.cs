using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>
/// Reading the French Ciqual 2025 download (#276). Fixtures/ciqual-sample holds two real foods ("Fromage blanc, nature"
/// 0 % and 2-3 % MG) from the alim and compo files.
/// </summary>
public sealed class CiqualDatasetTests
{
    private static List<GenericFood> Sample() =>
        [.. CiqualDataset.Read(Path.Combine(AppContext.BaseDirectory, "Fixtures", "ciqual-sample"))];

    [Fact]
    public void Reads_foods_with_a_ciqual_id_the_english_name_and_the_french_one_for_search()
    {
        var food = Sample().Single(f => f.Id == "ciqual:19646");

        Assert.Equal("Ciqual", food.Dataset);
        Assert.Equal("Quark, plain, 2-3% fat", food.Name);
        Assert.Equal("Fromage blanc, nature, 2-3% MG", food.LocalName);
    }

    [Fact]
    public void Reads_the_core_values_with_decimal_commas()
    {
        var food = Sample().Single(f => f.Id == "ciqual:19646");

        Assert.Equal((75.7m, 7.28m, 3.86m, 3.23m, 0.02m), (food.Kcal!.Value, food.ProteinG!.Value, food.CarbsG!.Value, food.FatG!.Value, food.FibreG!.Value));
        Assert.Equal(131m, food.Other["calcium"]);
        Assert.Equal(0.04m, food.Other["b6_pyridoxine"]);
    }

    [Fact]
    public void Traces_count_as_zero_and_a_below_value_as_half_of_it()
    {
        var food = Sample().Single(f => f.Id == "ciqual:19646");
        var skim = Sample().Single(f => f.Id == "ciqual:19644");

        Assert.Equal(0m, food.Other["vitamin_d"]);      // "traces"
        Assert.Equal(0.01m, food.Other["manganese"]);   // "< 0,02"
        Assert.Equal(0.05m, skim.FatG);                 // "< 0,1"
    }

    [Theory]
    [InlineData("59,7", 59.7)]
    [InlineData(" 1140 ", 1140)]
    [InlineData("traces", 0)]
    [InlineData("< 0,01", 0.005)]
    [InlineData("0", 0)]
    public void Reads_an_amount(string text, double expected) =>
        Assert.Equal((decimal)expected, CiqualDataset.Amount(text));

    [Theory]
    [InlineData("-")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("n.a.")]
    public void An_amount_that_was_not_measured_is_unknown(string? text) =>
        Assert.Null(CiqualDataset.Amount(text));

    [Fact]
    public void Every_other_key_is_a_catalog_nutrient()
    {
        Assert.All(Sample().SelectMany(f => f.Other.Keys), key => Assert.True(Bloom.Domain.Nutrition.NutrientCatalog.IsOther(key), key));
    }
}
