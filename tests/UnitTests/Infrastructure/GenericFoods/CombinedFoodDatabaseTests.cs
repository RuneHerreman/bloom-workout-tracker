using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Infrastructure.GenericFoods;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging.Abstractions;
using UnitTests.Application.Mocks;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Generic foods and Open Food Facts behind one search (#128).</summary>
public sealed class CombinedFoodDatabaseTests
{
    private static readonly FoodCandidate Banana = Generic("usda:173944", "Bananas, raw", 89);
    private static readonly FoodCandidate BananaBread = Generic("usda:174987", "Bread, banana, prepared from recipe", 326);
    private static readonly FoodCandidate ChiquitaBanana = Product("4012345678901", "Banana", "Chiquita", 90);
    private static readonly FoodCandidate BananaYoghurt = Product("5410000000001", "Banana yoghurt", "Danone", 95);
    private static readonly FoodCandidate SkyrBanana = Product("3329770000001", "Skyr banana", "Yoplait", 70);

    private static FoodCandidate Generic(string id, string name, decimal kcal) =>
        new(id, name, null, new FoodCandidateNutrients(kcal, 1, 20, 0.3m, 2), null, FoodSource.Generic, "USDA");

    private static FoodCandidate Product(string barcode, string name, string brand, decimal kcal) =>
        new(barcode, name, brand, new FoodCandidateNutrients(kcal, 1, 20, 0.3m, 2), null);

    private static CombinedFoodDatabase Combined(IFoodDatabase generic, IFoodDatabase products) =>
        new(generic, products, NullLogger<CombinedFoodDatabase>.Instance);

    [Fact]
    public async Task A_plain_query_lists_generic_foods_before_branded_products()
    {
        var found = await Combined(new StubFoodDatabase(Banana, BananaBread), new StubFoodDatabase(ChiquitaBanana, BananaYoghurt))
            .Search("banana", 20);

        Assert.Equal(["Bananas, raw", "Bread, banana, prepared from recipe", "Banana", "Banana yoghurt"], found.Found.Select(f => f.Name));
        Assert.Equal((FoodSource.Generic, 89m), (found.Found[0].Source, found.Found[0].Per100G.Kcal));
        Assert.False(found.Incomplete);
    }

    [Theory]
    [InlineData("chiquita banana")]
    [InlineData("Banana CHIQUITA")]
    public async Task A_query_that_names_a_brand_lists_the_products_first(string query)
    {
        var found = await Combined(new BrandAwareStub([Banana]), new BrandAwareStub([ChiquitaBanana, SkyrBanana])).Search(query, 20);

        Assert.Equal(["Banana", "Skyr banana", "Bananas, raw"], found.Found.Select(f => f.Name));
    }

    [Fact]
    public async Task A_product_whose_brand_is_just_the_food_does_not_push_the_food_down()
    {
        var found = await Combined(new StubFoodDatabase(Generic("usda:1", "Milk, whole", 61)), new StubFoodDatabase(Product("40000001", "Milk yogurt mix", "Milk", 139)))
            .Search("milk", 20);

        Assert.Equal(["Milk, whole", "Milk yogurt mix"], found.Found.Select(f => f.Name));
    }

    [Theory]
    [InlineData("appel", "Appel", "Apples, raw", false)]
    [InlineData("yoghurt", "Yoghurt", "Yogurt, plain", false)]
    [InlineData("havermout", "Havermout", "Oats, raw", false)]
    [InlineData("noten", "Noten", "Nuts", false)]
    [InlineData("gekookte rijst", "Gekookte rijst", "Rijst, gekookt", false)]
    [InlineData("gekookte rijst", "Gekookte rijst", "Rice, cooked", false)]
    [InlineData("mars", "Mars", "Marshmallow", true)]
    [InlineData("alpro yoghurt", "Alpro", "Yogurt, plain", true)]
    public void A_brand_that_is_a_food_in_the_language_typed_is_no_brand(string query, string brand, string food, bool names)
    {
        Assert.Equal(names, CombinedFoodDatabase.NamesABrand(query, [Product("12345678", "x", brand, 1)], [Generic("usda:1", food, 50)], "nl"));
    }

    [Theory]
    [InlineData("chicken breast", "Chicken Tonight", false)]
    [InlineData("ben & jerry's cookie dough", "Ben & Jerry's", true)]
    [InlineData("nutella", "Ferrero, Nutella", true)]
    [InlineData("rice", "Uncle Ben's", false)]
    public void A_brand_counts_only_when_all_of_it_is_in_the_query(string query, string brand, bool names)
    {
        Assert.Equal(names, CombinedFoodDatabase.NamesABrand(query, [Product("12345678", "x", brand, 1)]));
    }

    [Fact]
    public async Task A_barcode_is_looked_up_in_open_food_facts_only()
    {
        var generic = new StubFoodDatabase(Banana with { ExternalId = "4012345678901" });
        var products = new StubFoodDatabase(ChiquitaBanana);

        var found = await Combined(generic, products).ByBarcode("4012345678901");

        Assert.Same(ChiquitaBanana, found);
        Assert.Equal(0, generic.Calls);
    }

    [Fact]
    public async Task With_open_food_facts_down_generic_foods_still_come_back_marked_incomplete()
    {
        var found = await Combined(new StubFoodDatabase(Banana), new StubFoodDatabase(ChiquitaBanana) { Down = true })
            .Search("banana", 20);

        Assert.Equal(["Bananas, raw"], found.Found.Select(f => f.Name));
        Assert.True(found.Incomplete);
    }

    [Fact]
    public async Task With_no_generic_foods_the_search_is_open_food_facts_as_before()
    {
        var products = new StubFoodDatabase(ChiquitaBanana, BananaYoghurt);
        var empty = new StubFoodDatabase();

        var found = await Combined(empty, products).Search("banana", 20);
        var down = Combined(empty, new StubFoodDatabase(ChiquitaBanana) { Down = true });

        Assert.Equal((await products.Search("banana", 20)).Found, found.Found);
        Assert.False(found.Incomplete);
        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => down.Search("banana", 20));
    }

    [Fact]
    public async Task Generic_foods_take_at_most_half_the_list()
    {
        var many = Enumerable.Range(1, 15).Select(i => Generic($"usda:{i}", $"Bananas {i}", 89)).ToArray();
        var products = Enumerable.Range(1, 15).Select(i => Product($"40000000{i:00000}", $"Banana {i}", "Brand", 90)).ToArray();

        var found = await Combined(new StubFoodDatabase(many), new StubFoodDatabase(products)).Search("banana", 20);

        Assert.Equal(20, found.Found.Count);
        Assert.Equal(10, found.Found.Count(f => f.Source == FoodSource.Generic));
    }

    /// <summary>Finds a candidate when any word of the query is in its name, like a real full-text search.</summary>
    private sealed class BrandAwareStub(IReadOnlyList<FoodCandidate> all) : IFoodDatabase
    {
        public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            Task.FromResult(new FoodSearchResult(all
                .Where(c => query.Split(' ').Any(w => c.Name.Contains(w, StringComparison.OrdinalIgnoreCase)))
                .Take(limit).ToList()));

        public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) => Task.FromResult<FoodCandidate?>(null);
    }
}
