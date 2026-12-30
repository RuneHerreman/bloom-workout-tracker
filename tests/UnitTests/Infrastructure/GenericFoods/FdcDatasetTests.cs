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

    [Theory]
    [InlineData("SRLegacyFoods")]
    [InlineData("FoundationFoods")]
    public async Task Streaming_reads_the_same_foods_as_reading_the_whole_file(string dataset)
    {
        // A real download holds one dataset; the fixture holds both, so each gets a file of its own here.
        var fixture = System.Text.Json.Nodes.JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "fdc-sample.json")))!;
        var path = Path.Combine(Path.GetTempPath(), $"fdc-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(path, $"{{\n  \"{dataset}\": {fixture[dataset]!.ToJsonString()}\n}}\n");
        try
        {
            var whole = await FdcDataset.Read(path);
            var streamed = new List<GenericFood>();
            await foreach (var food in FdcDataset.Stream(path)) streamed.Add(food);

            Assert.NotEmpty(streamed);
            Assert.Equal(whole.Select(f => (f.Id, f.Name, f.Kcal)), streamed.Select(f => (f.Id, f.Name, f.Kcal)));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task Other_nutrients_are_kept_by_catalog_key_in_the_datasets_units()
    {
        var foods = await Sample();
        var banana = foods.Single(f => f.Name == "Bananas, raw");

        Assert.Equal(new Dictionary<string, decimal>
        {
            ["water"] = 74.91m,
            ["sugars"] = 12.23m,
            ["potassium"] = 358m,
            ["vitamin_c"] = 8.7m,
            ["b6_pyridoxine"] = 0.37m,
            ["magnesium"] = 27m,
            ["sodium"] = 1m,
            ["vitamin_a"] = 3m,
            ["folate"] = 20m,
        }, banana.Other);
        Assert.Empty(foods.Single(f => f.Name.StartsWith("Chicken", StringComparison.Ordinal)).Other);
    }

    [Fact]
    public void Omega_3_is_the_sum_of_its_fatty_acids_and_the_first_listed_number_wins()
    {
        var other = FdcNutrients.Read(new Dictionary<string, decimal>
        {
            ["851"] = 0.1m,
            ["629"] = 0.5m,
            ["631"] = 0.2m,
            ["621"] = 1.2m, // ALA, EPA, DPA, DHA
            ["619"] = 9m,                                                    // 18:3 undifferentiated: ALA is already known
            ["417"] = 30m,                                                   // total folate, no DFE
            ["999"] = 1m,                                                    // not a nutrient Bloom keeps
        });

        Assert.Equal(2m, other["omega_3"]);
        Assert.Equal(0.1m, other["omega_3_ala"]);
        Assert.Equal(30m, other["folate"]);
        Assert.Equal(5, other.Count); // omega-3, ALA, EPA, DHA, folate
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
    [InlineData("chick", "Chicken, ground, raw", "CHICK-FIL-A, hash browns")]
    [InlineData("chick", "Chicken, ground, raw", "Chicken, capons, giblets, raw")]
    [InlineData("chicken", "Chicken, broilers or fryers, breast, meat only, raw", "Chicken, liver, all classes, raw")]
    [InlineData("chicken", "Chicken, ground, raw", "Chicken egg, raw")]
    [InlineData("chicken", "Chicken breast fillet, raw", "Chicken stomach, raw")]
    [InlineData("milk", "Milk, whole", "Milk, human")]
    [InlineData("milk", "Milk, whole", "Milk, whole, raw")]
    [InlineData("milk", "Milk, whole", "Milk 'n Cereal bar")]
    [InlineData("milk chocolate", "Milk chocolate", "Milk, whole")]
    [InlineData("rice", "Rice, white, raw", "Rice, red, raw")]
    [InlineData("chicken liver", "Chicken, liver, all classes, raw", "Chicken, ground, raw")]
    public void Ranks_plain_foods_named_after_the_query_first(string query, string better, string worse)
    {
        var words = GenericFoodDatabase.Words(query);
        Assert.True(GenericFoodDatabase.Rank(better, words).CompareTo(GenericFoodDatabase.Rank(worse, words)) < 0,
            $"{better} {GenericFoodDatabase.Rank(better, words)} should rank before {worse} {GenericFoodDatabase.Rank(worse, words)}");
    }

    private const string Survey = """
        {"SurveyFoods":[
          {"fdcId":2710386,"description":"Coffee, Latte","dataType":"Survey (FNDDS)","foodCode":"92161100",
           "foodNutrients":[{"nutrient":{"number":"208"},"amount":42},{"nutrient":{"number":"203"},"amount":2.5},{"nutrient":{"number":"205"},"amount":3.8},{"nutrient":{"number":"204"},"amount":2}],
           "foodPortions":[
             {"measureUnit":{"name":"undetermined"},"modifier":"30000","gramWeight":30,"portionDescription":"1 fl oz"},
             {"measureUnit":{"name":"undetermined"},"modifier":"10215","gramWeight":240,"portionDescription":"1 cup (8 fl oz)"},
             {"measureUnit":{"name":"undetermined"},"modifier":"90000","gramWeight":360,"portionDescription":"Quantity not specified"},
             {"measureUnit":{"name":"undetermined"},"modifier":"62015","gramWeight":360,"portionDescription":"1 small"}]},
          {"fdcId":2705466,"description":"Chocolate milk, NFS","dataType":"Survey (FNDDS)","foodCode":"11511000","foodNutrients":[{"nutrient":{"number":"208"},"amount":80}],"foodPortions":[]},
          {"fdcId":2707155,"description":"Egg, whole, fried, NS as to fat","dataType":"Survey (FNDDS)","foodCode":"31105000","foodNutrients":[{"nutrient":{"number":"208"},"amount":196}],"foodPortions":[]}
        ]}
        """;

    [Fact]
    public async Task Survey_foods_are_read_for_search_with_readable_names_and_portions()
    {
        var path = Path.Combine(Path.GetTempPath(), $"fndds-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(path, Survey);
        try
        {
            var foods = new List<GenericFood>();
            await foreach (var food in FdcDataset.Stream(path)) foods.Add(food);

            // "NS as to" variants are left out and ", NFS" dropped; the ids keep the usda: prefix meal ideas know.
            Assert.Equal([("usda:2710386", "Coffee, Latte", "FNDDS"), ("usda:2705466", "Chocolate milk", "FNDDS")], foods.Select(f => (f.Id, f.Name, f.Dataset)));
            Assert.Equal([("1 cup", 240m), ("1 small", 360m)], foods[0].Portions.Select(p => (p.Name, p.Grams)));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task Meal_ideas_still_get_every_survey_food_as_it_was()
    {
        var path = Path.Combine(Path.GetTempPath(), $"fndds-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(path, Survey);
        try
        {
            var byCode = await FdcDataset.ReadByFoodCode(path);

            Assert.Equal(3, byCode.Count);
            Assert.Equal("Egg, whole, fried, NS as to fat", byCode[31105000].Name);
            Assert.Equal("USDA", byCode[31105000].Dataset);
        }
        finally
        {
            File.Delete(path);
        }
    }
}
