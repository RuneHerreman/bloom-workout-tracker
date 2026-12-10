using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Barcodes on your own foods (nutrients step 5): one food per barcode, and a scan finds yours first.</summary>
public sealed class BarcodeLookupTests : ApplicationTestBase
{
    private const string Cola = "5449000000996";
    private static readonly FoodCandidate ColaProduct = new(Cola, "Coca-Cola zero", "Coca-Cola", new FoodCandidateNutrients(0.3m, 0, 0, 0, 0), 330);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly UserId _bob = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly StubFoodDatabase _database = new(ColaProduct);

    private CreateFood Create(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<CreateFood>());
    private UpdateFood Update(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<UpdateFood>());
    private SearchFoods Search(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), _database, CreateLogger<SearchFoods>());
    private SaveDatabaseFood Save(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<SaveDatabaseFood>());

    private static readonly NutrientsData Zero = new(1, 0, 0, 0);

    private async Task<FoodData> Own(UserId user, string name, params string[] barcodes) =>
        (await Create(user).Execute(new CreateFoodInput(name, null, Zero, Barcodes: barcodes))).Food;

    [Fact]
    public async Task Scan_ShouldFindYourOwnFoodFirst_WithoutAskingTheDatabase()
    {
        await Own(_alice, "Cola, own values", "0" + Cola); // typed as GTIN-14: the same product

        var result = await Search(_alice).Execute(new SearchFoodsInput(Cola));

        Assert.Equal(["Cola, own values"], result.Foods.Select(f => f.Name));
        Assert.Equal([Cola], result.Foods[0].Barcodes);
        Assert.Empty(result.Products);
        Assert.Equal(0, _database.Calls);
    }

    [Fact]
    public async Task Scan_ShouldOnlyFindYourOwnFoods()
    {
        await Own(_bob, "Bob's cola", Cola);

        var result = await Search(_alice).Execute(new SearchFoodsInput(Cola));

        Assert.Empty(result.Foods);
        Assert.Equal(["Coca-Cola zero"], result.Products.Select(p => p.Name));
    }

    [Fact]
    public async Task ABarcodeOnAnotherFood_ShouldBeRefused_UnlessMoved()
    {
        var first = await Own(_alice, "Cola", Cola);

        var taken = await Assert.ThrowsAsync<BarcodeTakenException>(() => Own(_alice, "Cola again", Cola));
        Assert.Equal("Cola", taken.FoodName);

        var second = (await Create(_alice).Execute(new CreateFoodInput("Cola again", null, Zero, Barcodes: [Cola], MoveBarcodes: true))).Food;

        Assert.Equal([Cola], second.Barcodes);
        Assert.Empty(FoodRepository.All.Single(f => f.Id.Value == first.Id).Barcodes);
    }

    [Fact]
    public async Task Update_ShouldChangeTheBarcodes_AndLeaveThemWhenLeftOut()
    {
        var food = await Own(_alice, "Granola", "54490000");

        var kept = (await Update(_alice).Execute(new UpdateFoodInput(food.Id, "Granola", null, Zero))).Food;
        Assert.Equal(["54490000"], kept.Barcodes);

        var changed = (await Update(_alice).Execute(new UpdateFoodInput(food.Id, "Granola", null, Zero, Barcodes: [Cola]))).Food;
        Assert.Equal([Cola], changed.Barcodes);

        // Saving its own barcode again is no conflict.
        await Update(_alice).Execute(new UpdateFoodInput(food.Id, "Granola", null, Zero, Barcodes: [Cola]));
    }

    [Theory]
    [InlineData("5449000000997")]
    [InlineData("12345")]
    [InlineData("abc")]
    public async Task AWrongBarcode_ShouldBeRefused(string code) =>
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Own(_alice, "Cola", code));

    [Fact]
    public async Task SavingAProduct_ShouldGiveItItsBarcode_UnlessYouHaveAFoodWithIt()
    {
        var saved = (await Save(_alice).Execute(new SaveDatabaseFoodInput(Cola, "Coca-Cola zero", null, Zero))).Food;
        Assert.Equal([Cola], saved.Barcodes);

        var other = (await Save(_bob).Execute(new SaveDatabaseFoodInput(Cola, "Coca-Cola zero", null, Zero))).Food;
        Assert.Equal([Cola], other.Barcodes); // Bob's foods are his own

        var mine = await Own(_bob, "Cola, mine", "54490000");
        var product = (await Save(_bob).Execute(new SaveDatabaseFoodInput("54490000", "Cola mini", null, Zero))).Food;
        Assert.Empty(product.Barcodes!);
        Assert.Equal(["54490000"], mine.Barcodes);
    }
}
