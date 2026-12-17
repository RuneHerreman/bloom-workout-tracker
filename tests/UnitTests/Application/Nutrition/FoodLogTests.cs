using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

public sealed class FoodLogTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2026, 12, 5);
    private static readonly NutrientsData BreadPer100G = new(250, 10, 40, 4, 7);

    private readonly UserId _alice = EntityId();
    private readonly UserId _bob = EntityId();

    private static UserId EntityId() => Bloom.Domain.Shared.EntityId.New<UserId>();

    private CreateFood Create(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<CreateFood>());
    private UpdateFood Update(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<UpdateFood>());
    private DeleteFood Delete(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<DeleteFood>());
    private ListFoods List(UserId user) => new(UnitOfWork, StubCurrentUser.With(user));
    private LogFoodEntries LogPlate(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<LogFoodEntries>());
    private LogFoodEntry Log(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<LogFoodEntry>());
    private UpdateFoodEntry UpdateEntry(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<UpdateFoodEntry>());
    private DeleteFoodEntry DeleteEntry(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<DeleteFoodEntry>());
    private GetFoodDay Get(UserId user) => new(UnitOfWork, StubCurrentUser.With(user));
    private SetFoodDayStatus Status(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<SetFoodDayStatus>());

    private async Task<FoodData> Bread(UserId user) =>
        (await Create(user).Execute(new CreateFoodInput("Wholegrain bread", "Bakery", BreadPer100G, [new ServingSizeData("slice", 30)]))).Food;

    // ── Foods ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task CreateFood_AndUpdateFood_ShouldKeepTheChosenIcon()
    {
        var created = (await Create(_alice).Execute(new CreateFoodInput("Bread", null, BreadPer100G, Icon: "🍞"))).Food;
        Assert.Equal("🍞", created.Icon);

        var updated = (await Update(_alice).Execute(new UpdateFoodInput(created.Id, "Bread", null, BreadPer100G, Icon: "🥖"))).Food;
        Assert.Equal("🥖", updated.Icon);
    }

    [Fact]
    public async Task CreateFood_ShouldKeepTheOtherNutrients()
    {
        var per100 = BreadPer100G with { Other = new Dictionary<string, decimal> { ["sodium"] = 450, ["vitamin_c"] = 0 } };

        var food = (await Create(_alice).Execute(new CreateFoodInput("Bread", null, per100))).Food;

        Assert.Equal(450m, food.Per100G.Other!["sodium"]);
        Assert.Equal(0m, food.Per100G.Other["vitamin_c"]); // a known zero stays known
    }

    [Theory]
    [InlineData("vitamin_x", "'vitamin_x' isn't a nutrient Bloom knows.")]
    [InlineData("fibre", "'fibre' has its own field, not part of the other nutrients.")]
    public async Task CreateFood_ShouldRefuseUnknownNutrients(string key, string message)
    {
        var per100 = BreadPer100G with { Other = new Dictionary<string, decimal> { [key] = 1 } };

        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() => Create(_alice).Execute(new CreateFoodInput("Bread", null, per100)));

        Assert.Equal(message, e.Message);
    }

    [Fact]
    public async Task CreateFood_ShouldRefuseTextAsIcon()
    {
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Create(_alice).Execute(new CreateFoodInput("Bread", null, BreadPer100G, Icon: "bread")));
    }

    [Fact]
    public async Task CreateFood_ShouldReturnIt_AndListItForItsOwnerOnly()
    {
        var bread = await Bread(_alice);

        Assert.Equal("Wholegrain bread", bread.Name);
        Assert.Equal([new ServingSizeData("slice", 30)], bread.Servings);
        Assert.Equal("Manual", bread.Source);
        Assert.Single((await List(_alice).Execute(new ListFoodsInput("grain"))).Foods);
        Assert.Empty((await List(_bob).Execute(new ListFoodsInput())).Foods);
    }

    [Theory]
    [InlineData("", 100, "A food needs a name.")]
    [InlineData("Oil", 1000, "Per 100 g a food has at most 900 kcal and 100 g of protein, carbs and fat together.")]
    [InlineData("Oil", -1, "Calories and macros can't be negative.")]
    public async Task CreateFood_Invalid_ShouldSayWhy(string name, decimal kcal, string message)
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Create(_alice).Execute(new CreateFoodInput(name, null, new NutrientsData(kcal, 0, 0, 0))));
        Assert.Equal(message, e.Message);
    }

    [Fact]
    public async Task UpdateFood_ShouldNotChangeEntriesAlreadyLogged()
    {
        var bread = await Bread(_alice);
        await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 150));

        await Update(_alice).Execute(new UpdateFoodInput(bread.Id, "Bread", null, new NutrientsData(400, 20, 60, 8)));

        var day = (await Get(_alice).Execute(new GetFoodDayInput(Day))).Day;
        Assert.Equal(375, day.Entries[0].Nutrients.Kcal);
        Assert.Equal("Wholegrain bread", day.Entries[0].Name);
    }

    [Fact]
    public async Task UpdateOrDeleteSomeoneElsesFood_ShouldBeNotFound()
    {
        var bread = await Bread(_alice);
        await Assert.ThrowsAsync<FoodNotFoundException>(() =>
            Update(_bob).Execute(new UpdateFoodInput(bread.Id, "Mine", null, BreadPer100G)));
        await Assert.ThrowsAsync<FoodNotFoundException>(() => Delete(_bob).Execute(new DeleteFoodInput(bread.Id)));
    }

    [Fact]
    public async Task DeleteFood_ShouldKeepItsEntries()
    {
        var bread = await Bread(_alice);
        await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 100));

        await Delete(_alice).Execute(new DeleteFoodInput(bread.Id));

        Assert.Empty(FoodRepository.All);
        Assert.Equal(250, (await Get(_alice).Execute(new GetFoodDayInput(Day))).Day.Totals.Kcal);
    }

    // ── Logging ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task LogFood_ShouldCreateTheDayAndUpdateItsTotals()
    {
        var bread = await Bread(_alice);

        var output = await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 150));

        Assert.Equal(375, output.Entry.Nutrients.Kcal);
        Assert.Equal(375, output.Day.Totals.Kcal);
        Assert.Equal("Complete", output.Day.Status);
    }

    [Fact]
    public async Task LogFood_InServings_ShouldKeepThePortionToShowIt()
    {
        var bread = await Bread(_alice);

        var output = await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 60, ServingName: "slice", ServingCount: 2));

        Assert.Equal(60, output.Entry.Grams);
        Assert.Equal("slice", output.Entry.ServingName);
        Assert.Equal(2, output.Entry.ServingCount);
    }

    [Fact]
    public async Task QuickAdd_ShouldCountLikeAnyEntry()
    {
        var bread = await Bread(_alice);
        await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 100));

        var output = await Log(_alice).Execute(new LogFoodEntryInput(Day, Name: "Restaurant", Nutrients: new NutrientsData(900, 40, 0, 0)));

        Assert.Null(output.Entry.FoodId);
        Assert.Equal(1150, output.Day.Totals.Kcal);
        Assert.Equal(50, output.Day.Totals.ProteinG);
    }

    [Fact]
    public async Task Log_SameClientIdTwice_ShouldLogOnce()
    {
        var bread = await Bread(_alice);
        var clientId = Guid.NewGuid();

        var first = await Log(_alice).Execute(new LogFoodEntryInput(Day, clientId, bread.Id, 100));
        var second = await Log(_alice).Execute(new LogFoodEntryInput(Day, clientId, bread.Id, 100));

        Assert.Equal(first.Entry.Id, second.Entry.Id);
        Assert.Single(second.Day.Entries);
    }

    [Fact]
    public async Task Log_SomeoneElsesFood_ShouldBeNotFound()
    {
        var bread = await Bread(_alice);
        await Assert.ThrowsAsync<FoodNotFoundException>(() =>
            Log(_bob).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 100)));
    }

    [Theory]
    [InlineData(0, "The amount must be between 0 and 10000 g.")]
    [InlineData(10_001, "The amount must be between 0 and 10000 g.")]
    public async Task Log_Invalid_ShouldSayWhy(decimal grams, string message)
    {
        var bread = await Bread(_alice);
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: grams)));
        Assert.Equal(message, e.Message);
    }

    [Fact]
    public async Task Log_NeitherFoodNorNutrients_ShouldSayWhatsMissing() =>
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Log(_alice).Execute(new LogFoodEntryInput(Day)));

    [Fact]
    public async Task Log_InTheFuture_ShouldWork_ToPlanMeals()
    {
        var planned = await Log(_alice).Execute(
            new LogFoodEntryInput(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(400), Nutrients: new NutrientsData(100, 0, 0, 0)));
        Assert.Equal(100, planned.Entry.Nutrients.Kcal);
    }

    [Fact]
    public async Task UpdateEntry_ShouldChangeTheAmount()
    {
        var bread = await Bread(_alice);
        var logged = await Log(_alice).Execute(new LogFoodEntryInput(Day, FoodId: bread.Id, Grams: 100));

        var output = await UpdateEntry(_alice).Execute(new UpdateFoodEntryInput(Day, logged.Entry.Id, Grams: 200));
        Assert.Equal(500, output.Day.Totals.Kcal);
    }

    [Fact]
    public async Task UpdateEntry_QuickAdd_ShouldChangeItsTotals()
    {
        var logged = await Log(_alice).Execute(new LogFoodEntryInput(Day, Name: "Bar", Nutrients: new NutrientsData(200, 10, 20, 8)));

        var output = await UpdateEntry(_alice).Execute(new UpdateFoodEntryInput(Day, logged.Entry.Id, Nutrients: new NutrientsData(250, 12, 25, 9)));

        Assert.Equal("Bar", output.Entry.Name);
        Assert.Equal(250, output.Day.Totals.Kcal);
    }

    [Fact]
    public async Task UpdateOrDeleteSomeoneElsesEntry_ShouldBeNotFound()
    {
        var logged = await Log(_alice).Execute(new LogFoodEntryInput(Day, Nutrients: new NutrientsData(200, 10, 20, 8)));

        await Assert.ThrowsAsync<FoodEntryNotFoundException>(() =>
            UpdateEntry(_bob).Execute(new UpdateFoodEntryInput(Day, logged.Entry.Id, Nutrients: new NutrientsData(1, 0, 0, 0))));
        await Assert.ThrowsAsync<FoodEntryNotFoundException>(() => DeleteEntry(_bob).Execute(new DeleteFoodEntryInput(Day, logged.Entry.Id)));
    }

    [Fact]
    public async Task DeleteEntry_ShouldReturnTheDayWithoutIt()
    {
        var logged = await Log(_alice).Execute(new LogFoodEntryInput(Day, Nutrients: new NutrientsData(200, 10, 20, 8)));

        var output = await DeleteEntry(_alice).Execute(new DeleteFoodEntryInput(Day, logged.Entry.Id));

        Assert.Empty(output.Day.Entries);
        Assert.Equal(0, output.Day.Totals.Kcal);
    }

    // ── Day ──────────────────────────────────────────────────────────────────

    [Fact]
    public async Task GetDay_NothingLogged_ShouldBeEmptyAndComplete()
    {
        var day = (await Get(_alice).Execute(new GetFoodDayInput(Day))).Day;

        Assert.Equal(Day, day.Date);
        Assert.Equal("Complete", day.Status);
        Assert.Empty(day.Entries);
    }

    [Fact]
    public async Task MarkIncomplete_ShouldStick()
    {
        await Log(_alice).Execute(new LogFoodEntryInput(Day, Nutrients: new NutrientsData(400, 0, 0, 0)));

        await Status(_alice).Execute(new SetFoodDayStatusInput(Day, "Incomplete"));

        Assert.Equal("Incomplete", (await Get(_alice).Execute(new GetFoodDayInput(Day))).Day.Status);
    }

    [Fact]
    public async Task Status_Unknown_ShouldBeRefused() =>
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Status(_alice).Execute(new SetFoodDayStatusInput(Day, "Done")));

    // ── A whole plate ────────────────────────────────────────────────────────

    [Fact]
    public async Task LogFoodEntries_ShouldLogEveryItem_AndAReplayNothingTwice()
    {
        var bread = await Bread(_alice);
        var clientId = Guid.NewGuid();
        var input = new LogFoodEntriesInput(Day, [new FoodEntryItem(bread.Id, 60), new FoodEntryItem(Name: "Coffee", Nutrients: new NutrientsData(5, 0, 1, 0))], clientId);

        var first = await LogPlate(_alice).Execute(input);
        var again = await LogPlate(_alice).Execute(input);

        Assert.Equal(2, first.Entries.Count);
        Assert.Equal(FoodLogging.ItemClientId(clientId, 0), first.Entries[0].ClientId);
        Assert.Equal(2, again.Day.Entries.Count);
    }

    [Fact]
    public async Task LogFoodEntries_OneBadItem_ShouldLogNothing()
    {
        var bread = await Bread(_alice);
        var input = new LogFoodEntriesInput(Day, [new FoodEntryItem(bread.Id, 60), new FoodEntryItem(Guid.NewGuid(), 50)], Guid.NewGuid());

        await Assert.ThrowsAnyAsync<Exception>(() => LogPlate(_alice).Execute(input));

        Assert.Empty((await Get(_alice).Execute(new GetFoodDayInput(Day))).Day.Entries);
    }
}
