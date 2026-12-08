using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>
/// Reading USDA FoodData Central downloads (#128). Fixtures/fdc-sample.json holds real foods from the SR Legacy
/// (2018-04) and Foundation Foods (2026-10) JSON, trimmed to the nutrients Bloom reads.
/// </summary>
public sealed class FdcDatasetTests
{
    private static async Task<IReadOnlyList<GenericFood>> Sample() =>
        await FdcDataset.Read(Path.Combine(AppContext.BaseDirectory, "Fixtures", "fdc-sample.json"));

    [Fact]
    public async Task Reads_both_datasets_with_values_per_100_g()
    {
        var foods = await Sample();
        var banana = foods.Single(f => f.Name == "Bananas, raw");

        Assert.Equal(5, foods.Count);
        Assert.Equal(("usda:173944", "USDA"), (banana.Id, banana.Dataset));
        Assert.Equal((89m, 1.09m, 22.8m, 0.33m, 2.6m), (banana.Kcal!.Value, banana.ProteinG!.Value, banana.CarbsG!.Value, banana.FatG!.Value, banana.FibreG!.Value));
    }

    [Fact]
    public async Task A_foundation_food_without_published_kcal_uses_the_atwater_specific_value()
    {
        var chicken = (await Sample()).Single(f => f.Name == "Chicken, breast, boneless, skinless, raw");

        Assert.Equal(112m, chicken.Kcal);
        Assert.Equal(22.5m, chicken.ProteinG);
        Assert.Null(chicken.FibreG);
        Assert.Empty(chicken.Portions); // only a RACC, the label reference amount
    }

    [Fact]
    public async Task Portions_are_named_like_the_dataset_in_its_order()
    {
        var banana = (await Sample()).Single(f => f.Name == "Bananas, raw");

        Assert.Equal(
        [
            new GenericFoodPortion("1 cup, mashed", 225),
            new GenericFoodPortion("1 cup, sliced", 150),
            new GenericFoodPortion("1 extra small (less than 6\" long)", 81),
            new GenericFoodPortion("1 small (6\" to 6-7/8\" long)", 101),
            new GenericFoodPortion("1 medium (7\" to 7-7/8\" long)", 118),
            new GenericFoodPortion("1 large (8\" to 8-7/8\" long)", 136),
            new GenericFoodPortion("1 extra large (9\" or longer)", 152),
            new GenericFoodPortion("1 NLEA serving", 126),
        ], banana.Portions);
    }

    [Theory]
    [InlineData(1, "undetermined", "slice or ring (3\" dia) with liquid and a lot more words", 49, "1 slice or ring")]
    [InlineData(2, "tablespoon", "", 33.9, "2 tablespoon")]
    [InlineData(1, "Banana", "Peeled", 110, "1 banana, peeled")]
    [InlineData(0.75, "undetermined", "cup (1 NLEA serving)", 27, "0.75 cup (1 NLEA serving)")]
    public void A_portion_name_fits_a_serving(decimal amount, string unit, string modifier, decimal grams, string name)
    {
        var portion = FdcDataset.Portion(new FdcDataset.FdcPortion(amount, amount, new FdcDataset.FdcUnit(unit), modifier, null, grams, 1));

        Assert.Equal(new GenericFoodPortion(name, grams), portion);
    }

    [Theory]
    [InlineData("RACC", "", 30)]
    [InlineData("cup", "", 0)]
    [InlineData("undetermined", "", 30)]
    public void Unusable_portions_are_left_out(string unit, string modifier, decimal grams)
    {
        Assert.Null(FdcDataset.Portion(new FdcDataset.FdcPortion(1, 1, new FdcDataset.FdcUnit(unit), modifier, null, grams, 1)));
    }

    [Theory]
    [InlineData("banana", "Bananas, raw", "Bananas, dehydrated, or banana powder")]
    [InlineData("banana", "Bananas, dehydrated, or banana powder", "Babyfood, fruit, bananas with tapioca, strained")]
    [InlineData("egg", "Egg, whole, raw, fresh", "Eggnog")]
    [InlineData("salmon", "Salmon, Atlantic, wild, raw", "Salmonberries, raw (Alaska Native)")]
    [InlineData("salmon", "Fish, salmon, Atlantic, wild, raw", "Salmon nuggets, breaded, frozen, heated")]
    [InlineData("banana", "Bananas, raw", "Babyfood, fruit, bananas, raw")]
    [InlineData("milk", "Milk, sheep, fluid", "Nuts, coconut milk, raw (liquid expressed from grated meat and water)")]
    [InlineData("milk", "Milk, sheep, fluid", "Crackers, milk")]
    [InlineData("apple", "Apples, raw, without skin", "Rose-apples, raw")]
    [InlineData("banana", "Bananas, overripe, raw", "Pepper, banana, raw")]
    [InlineData("rice cooked", "Rice, white, glutinous, unenriched, cooked", "Wild rice, cooked")]
    [InlineData("apple", "Apples, raw, with skin", "APPLEBEE'S, chili")]
    [InlineData("berry", "Strawberries, raw", "Peanut butter, smooth")]
    [InlineData("chicken breast", "Chicken, breast, boneless, skinless, raw", "Soup, chicken, breast style")]
    [InlineData("rice cooked", "Rice, white, long-grain, regular, enriched, cooked", "Rice, brown, parboiled, cooked, UNCLE BENS")]
    [InlineData("eggs", "Egg, whole, raw, fresh", "Eggplant, raw")]
    [InlineData("cherry", "Cherries, sweet, raw", "Cherry tomatoes")]
    public void Ranks_plain_foods_named_after_the_query_first(string query, string better, string worse)
    {
        var words = GenericFoodDatabase.Words(query);
        Assert.True(GenericFoodDatabase.Rank(better, words).CompareTo(GenericFoodDatabase.Rank(worse, words)) < 0,
            $"{better} {GenericFoodDatabase.Rank(better, words)} should rank before {worse} {GenericFoodDatabase.Rank(worse, words)}");
    }
}
