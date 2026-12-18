using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Generic foods (USDA) in food search and saving them (#128).</summary>
public sealed class GenericFoodSearchTests : ApplicationTestBase
{
    private static readonly FoodCandidate Banana = new("usda:173944", "Bananas, raw", null,
        new FoodCandidateNutrients(89, 1.09m, 22.84m, 0.33m, 2.6m), null, FoodSource.Generic, "USDA",
        [new FoodCandidatePortion("1 medium (7\" to 7-7/8\" long)", 118), new FoodCandidatePortion("1 cup, sliced", 150)]);
    private static readonly FoodCandidate BananaChips = new("8410128112345", "Banana chips", "Hacendado",
        new FoodCandidateNutrients(519, 2.3m, 58, 33.6m, 7.7m), 30);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly StubFoodDatabase _database = new(Banana, BananaChips);

    private SearchFoods Search() => new(UnitOfWork, StubCurrentUser.With(_alice), _database, CreateLogger<SearchFoods>());
    private SaveDatabaseFood Save() => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<SaveDatabaseFood>());

    private static SaveDatabaseFoodInput AsInput(ProductData p) => new(p.ExternalId, p.Name, p.Brand,
        new NutrientsData(p.Per100G.Kcal ?? 0, p.Per100G.ProteinG ?? 0, p.Per100G.CarbsG ?? 0, p.Per100G.FatG ?? 0, p.Per100G.FibreG),
        p.Servings, p.Source);

    [Fact]
    public async Task Search_ShouldListGenericFoodsWithTheirSourceAndDataset()
    {
        var found = await Search().Execute(new SearchFoodsInput("banana"));

        var banana = found.Products[0];
        Assert.Equal(("usda:173944", "Generic", "USDA"), (banana.ExternalId, banana.Source, banana.Dataset));
        Assert.Equal(89, banana.Per100G.Kcal);
        Assert.True(banana.Complete);
        Assert.Equal(("OpenFoodFacts", null), (found.Products[1].Source, found.Products[1].Dataset));
    }

    [Fact]
    public async Task Search_ShouldOfferAGenericFoodsPortionsAsServings()
    {
        var found = await Search().Execute(new SearchFoodsInput("banana"));

        Assert.Equal([new ServingSizeData("1 medium (7\" to 7-7/8\" long)", 118), new ServingSizeData("1 cup, sliced", 150)],
            found.Products[0].Servings);
        Assert.Equal([new ServingSizeData("1 serving", 30)], found.Products[1].Servings);
    }

    [Fact]
    public async Task Save_TheSameGenericFoodTwice_ShouldKeepOneCopy_AndSearchShouldReturnIt()
    {
        var product = (await Search().Execute(new SearchFoodsInput("banana"))).Products[0];

        var first = await Save().Execute(AsInput(product));
        var second = await Save().Execute(AsInput(product));
        var again = await Search().Execute(new SearchFoodsInput("banana"));

        Assert.True(first.Created);
        Assert.False(second.Created);
        Assert.Equal(first.Food.Id, second.Food.Id);
        Assert.Equal(("Generic", "usda:173944"), (first.Food.Source, first.Food.ExternalId));
        Assert.Equal(2, first.Food.Servings.Count);
        Assert.Equal([first.Food.Id], again.Foods.Select(f => f.Id));
        Assert.Equal(["Banana chips"], again.Products.Select(p => p.Name));
    }

    [Theory]
    [InlineData(0)] // generic
    [InlineData(1)] // Open Food Facts
    public async Task AddingAPortionToASavedFood_ShouldChangeOnlyThatCopy(int index)
    {
        var product = (await Search().Execute(new SearchFoodsInput("banana"))).Products[index];
        var copy = (await Save().Execute(AsInput(product))).Food;
        var update = new UpdateFood(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<UpdateFood>());

        await update.Execute(new UpdateFoodInput(copy.Id, copy.Name, copy.Brand, copy.Per100G,
            [.. copy.Servings, new ServingSizeData("piece", 120)], copy.Icon));

        var bob = StubCurrentUser.With(Bloom.Domain.Shared.EntityId.New<UserId>());
        var forBob = await new SearchFoods(UnitOfWork, bob, _database, CreateLogger<SearchFoods>()).Execute(new SearchFoodsInput("banana"));
        var again = (await Save().Execute(AsInput(product))).Food;
        Assert.Equal(new ServingSizeData("piece", 120), again.Servings[^1]);
        Assert.Equal((copy.Source, copy.ExternalId), (again.Source, again.ExternalId));
        Assert.Equal(product.Servings, forBob.Products[index].Servings);
    }

    [Fact]
    public async Task Save_AGenericFood_ShouldNotReuseAProductWithTheSameExternalId()
    {
        var generic = await Save().Execute(new SaveDatabaseFoodInput("usda:12345678", "Thing", null, new NutrientsData(100, 1, 1, 1), Source: "Generic"));
        var product = await Save().Execute(new SaveDatabaseFoodInput("12345678", "Thing", null, new NutrientsData(100, 1, 1, 1)));

        Assert.NotEqual(generic.Food.Id, product.Food.Id);
        Assert.Equal("OpenFoodFacts", product.Food.Source);
    }

    [Fact]
    public async Task Search_WithPartOfTheDatabaseDown_ShouldStillListWhatWasFound_AndSaySo()
    {
        _database.Incomplete = true;

        var found = await Search().Execute(new SearchFoodsInput("banana"));

        Assert.True(found.OnlineUnavailable);
        Assert.Contains(found.Products, p => p.ExternalId == "usda:173944");
    }

    [Theory]
    [InlineData("173944", "Generic")]
    [InlineData("usda:", "Generic")]
    [InlineData("USDA:173944", "Generic")]
    [InlineData("usda:173944", "Nevo")]
    [InlineData("usda:173944", null)]
    public async Task Save_WithAnIdThatDoesntFitItsSource_ShouldSayWhy(string externalId, string? source)
    {
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Save().Execute(new SaveDatabaseFoodInput(externalId, "Thing", null, new NutrientsData(100, 1, 1, 1), Source: source)));
    }
}
