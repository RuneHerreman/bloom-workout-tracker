using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>#180: foods eaten together and usual meals.</summary>
public sealed class FoodPairsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 13);
    private static readonly DateTimeOffset At8 = new(2026, 12, 13, 8, 0, 0, TimeSpan.FromHours(1));

    private User? _user;
    private UserId _alice => (_user ??= User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1))).Id;

    private async Task<User> SeedUser()
    {
        _ = _alice;
        await UserRepository.Save(_user!);
        return _user!;
    }

    private LogFoodEntry Log => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<LogFoodEntry>());
    private CreateFood Create => new(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<CreateFood>());
    private GetUsualMeals Usual => new(UnitOfWork, StubCurrentUser.With(_alice));
    private GetFoodsGoingWith GoesWith => new(UnitOfWork, StubCurrentUser.With(_alice));

    private async Task<FoodData> Food(string name) =>
        (await Create.Execute(new CreateFoodInput(name, null, new NutrientsData(100, 10, 10, 1)))).Food;

    /// <summary>A meal of these foods, at <paramref name="hour"/> local, <paramref name="daysAgo"/> days ago.</summary>
    private async Task Eat(int daysAgo, int hour, params (FoodData Food, decimal Grams)[] foods)
    {
        var date = Today.AddDays(-daysAgo);
        var at = date.ToDateTime(new TimeOnly(hour - 1, 0), DateTimeKind.Utc);
        foreach (var (food, grams) in foods)
            await Log.Execute(new LogFoodEntryInput(date, null, food.Id, grams, LoggedAt: at));
    }

    private async Task<GetUsualMealsOutput> UsualAt(DateTimeOffset at)
    {
        await SeedUser();
        return await Usual.Execute(new GetUsualMealsInput(at));
    }

    private static string Names(UsualMealData m) => string.Join("+", m.Items.Select(i => i.Food.Name).Order());

    [Fact]
    public async Task TenMorningsOfTheSameBreakfast_ComeFirstWithMedianAmounts()
    {
        var (oats, skyr, banana, rice) = (await Food("Oats"), await Food("Skyr"), await Food("Banana"), await Food("Rice"));
        var curry = await Food("Curry");
        for (var day = 1; day <= 12; day++) await Eat(day, 19, (rice, 200), (curry, 150));
        for (var day = 1; day <= 10; day++) await Eat(day, 8, (oats, day <= 5 ? 60 : 80), (skyr, 150), (banana, 120));

        var out_ = await UsualAt(At8);

        Assert.Equal(["Banana+Oats+Skyr", "Curry+Rice"], out_.Meals.Select(Names));
        var breakfast = out_.Meals[0];
        Assert.Equal((10, 8 * 60, true), (breakfast.Days, breakfast.Minute, breakfast.AroundNow));
        Assert.Equal(70, breakfast.Items.Single(i => i.Food.Name == "Oats").Grams);
        Assert.Equal(12, out_.LoggedDays);
    }

    [Theory]
    [InlineData(3, new[] { "Oats+Skyr", "Banana+Oats+Skyr" })]   // the larger set is rare enough: both
    [InlineData(9, new[] { "Banana+Oats+Skyr" })]                // the banana is almost always there: only the larger
    [InlineData(2, new[] { "Oats+Skyr" })]                       // twice is not a habit
    public async Task ASmallerSetIsListedUnlessTheLargerOneAlmostAlwaysComesWithIt(int withBanana, string[] expected)
    {
        var (oats, skyr, banana) = (await Food("Oats"), await Food("Skyr"), await Food("Banana"));
        for (var day = 1; day <= 10; day++)
            await Eat(day, 8, day <= withBanana ? [(oats, 60), (skyr, 150), (banana, 120)] : [(oats, 60), (skyr, 150)]);

        Assert.Equal(expected, (await UsualAt(At8)).Meals.Select(Names));
    }

    [Fact]
    public async Task ALongMealRepeated_IsListedOnce()
    {
        var foods = new List<(FoodData, decimal)>();
        for (var i = 0; i < 8; i++) foods.Add((await Food($"Food {i}"), 50));
        for (var day = 1; day <= 4; day++) await Eat(day, 8, [.. foods]);

        Assert.Equal(6, Assert.Single((await UsualAt(At8)).Meals).Items.Count);
    }

    [Fact]
    public async Task OatsOnThePlate_OffersSkyrButNotCoffee()
    {
        var (oats, skyr, coffee, rice) = (await Food("Oats"), await Food("Skyr"), await Food("Coffee"), await Food("Rice"));
        for (var day = 1; day <= 12; day++)
        {
            await Eat(day, 8, day <= 9 ? [(oats, 60), (skyr, 150), (coffee, 200)] : [(oats, 60), (coffee, 200)]);
            await Eat(day, 19, (rice, 200), (coffee, 200));
        }
        await SeedUser();

        var offer = Assert.Single((await GoesWith.Execute(new GetFoodsGoingWithInput([oats.Id], Today))).Foods);

        Assert.Equal(("Skyr", 150m, "Oats", 9, 12), (offer.Food.Name, offer.Grams, offer.With, offer.Times, offer.Of));
    }

    [Fact]
    public async Task ABreakfastAlreadyEatenToday_IsNotOfferedAgain()
    {
        var (oats, skyr) = (await Food("Oats"), await Food("Skyr"));
        for (var day = 0; day <= 5; day++) await Eat(day, 8, (oats, 60), (skyr, 150));

        Assert.Empty((await UsualAt(At8)).Meals);
    }

    [Fact]
    public async Task QuickAddsYouRepeat_AreAUsualMealWhenAskedFor()
    {
        var rice = await Food("Rice");
        for (var day = 1; day <= 4; day++)
        {
            await Eat(day, 8, (rice, 200));
            await Log.Execute(new LogFoodEntryInput(Today.AddDays(-day), Name: "Curry", Nutrients: new(300, 20, 5, 7),
                LoggedAt: Today.AddDays(-day).ToDateTime(new TimeOnly(7, 5), DateTimeKind.Utc)));
        }
        await SeedUser();

        Assert.Empty((await Usual.Execute(new GetUsualMealsInput(At8))).Meals);
        Assert.Equal("Curry+Rice", Names(Assert.Single((await Usual.Execute(new GetUsualMealsInput(At8, QuickAdds: true))).Meals)));
    }

    [Fact]
    public async Task ADeletedFoodAndQuickAdds_TakeNoPart()
    {
        var (oats, skyr) = (await Food("Oats"), await Food("Skyr"));
        var rice = await Food("Rice");
        for (var day = 1; day <= 4; day++)
        {
            await Eat(day, 8, (oats, 60), (skyr, 150));
            await Eat(day, 19, (rice, 200));
            await Log.Execute(new LogFoodEntryInput(Today.AddDays(-day), Name: "Sauce", Nutrients: new(90, 1, 5, 7),
                LoggedAt: Today.AddDays(-day).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc)));
        }
        Assert.Equal(["Oats+Skyr"], (await UsualAt(At8)).Meals.Select(Names));

        await new DeleteFood(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<DeleteFood>()).Execute(new DeleteFoodInput(skyr.Id));

        Assert.Empty((await Usual.Execute(new GetUsualMealsInput(At8))).Meals);
        Assert.Empty((await GoesWith.Execute(new GetFoodsGoingWithInput([oats.Id], Today))).Foods);
    }

    [Fact]
    public async Task SwitchedOff_BothAreEmpty()
    {
        var (oats, skyr) = (await Food("Oats"), await Food("Skyr"));
        var rice = await Food("Rice");
        for (var day = 1; day <= 4; day++)
        {
            await Eat(day, 8, (oats, 60), (skyr, 150));
            await Eat(day, 19, (rice, 200));
        }
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { FoodSuggestions = false });

        Assert.Empty((await Usual.Execute(new GetUsualMealsInput(At8))).Meals);
        Assert.Empty((await GoesWith.Execute(new GetFoodsGoingWithInput([oats.Id], Today))).Foods);
    }

    [Fact]
    public async Task AUsualMeal_CanBeSavedAsAMeal()
    {
        var (oats, skyr) = (await Food("Oats"), await Food("Skyr"));
        var save = new CreateSavedMeal(UnitOfWork, StubCurrentUser.With(_alice), CreateLogger<CreateSavedMeal>());

        var meal = (await save.Execute(new CreateSavedMealInput("Oats, Skyr", Today, Foods: [new(oats.Id, 60), new(skyr.Id, 150)]))).Meal;

        Assert.Equal([("Oats", (decimal?)60), ("Skyr", 150)], meal.Items.Select(i => (i.Name, i.Grams)));
        Assert.Equal(210, meal.Totals.Kcal);
    }
}
