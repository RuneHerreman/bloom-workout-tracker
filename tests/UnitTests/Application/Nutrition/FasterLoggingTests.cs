using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>#109: recents, copying, saved meals and recipes.</summary>
public sealed class FasterLoggingTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 5);
    private static readonly DateOnly Yesterday = Today.AddDays(-1);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly UserId _bob = Bloom.Domain.Shared.EntityId.New<UserId>();

    private CreateFood Create(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateFood>());
    private UpdateFood Update(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<UpdateFood>());
    private DeleteFood Delete(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<DeleteFood>());
    private LogFoodEntry Log(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<LogFoodEntry>());
    private UpdateFoodEntry UpdateEntry(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<UpdateFoodEntry>());
    private GetFoodDay Get(UserId u) => new(UnitOfWork, StubCurrentUser.With(u));
    private GetRecentFoods Recent(UserId u) => new(UnitOfWork, StubCurrentUser.With(u));
    private CopyFoodEntries Copy(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CopyFoodEntries>());
    private CreateSavedMeal SaveMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateSavedMeal>());
    private ListSavedMeals SavedMeals(UserId u) => new(UnitOfWork, StubCurrentUser.With(u));
    private DeleteSavedMeal DeleteMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<DeleteSavedMeal>());
    private LogSavedMeal LogMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<LogSavedMeal>());
    private CreateRecipe CreateRecipe(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateRecipe>());
    private UpdateRecipe UpdateRecipe(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<UpdateRecipe>());

    private async Task<FoodData> Food(UserId u, string name, NutrientsData per100G) =>
        (await Create(u).Execute(new CreateFoodInput(name, null, per100G))).Food;

    private Task<LogFoodEntryOutput> Eat(UserId u, DateOnly date, FoodData food, decimal grams, Guid? clientId = null) =>
        Log(u).Execute(new LogFoodEntryInput(date, clientId, food.Id, grams));

    // ── Recent foods ─────────────────────────────────────────────────────────

    [Fact]
    public async Task RecentFoods_OatsLoggedThreeTimesAt200g_ComeFirstWith200g()
    {
        var oats = await Food(_alice, "Oats", new(370, 13, 60, 7));
        var milk = await Food(_alice, "Milk", new(64, 3.4m, 4.8m, 3.6m));
        await Eat(_alice, Today.AddDays(-3), oats, 200);
        await Eat(_alice, Today.AddDays(-2), oats, 200);
        await Eat(_alice, Today.AddDays(-2), milk, 100);
        await Eat(_alice, Today.AddDays(-1), oats, 200);
        await Eat(_alice, Today, milk, 250);

        var recent = (await Recent(_alice).Execute(new GetRecentFoodsInput(Today))).Foods;

        Assert.Equal(["Oats", "Milk"], recent.Select(r => r.Food.Name));
        Assert.Equal(200, recent[0].Grams);
        Assert.Equal(3, recent[0].TimesLogged);
        Assert.Equal(250, recent[1].Grams); // the last amount
    }

    [Fact]
    public async Task RecentFoods_AFoodLoggedOnceByThePortion_IsStillThereAmongManyOthers()
    {
        for (var i = 0; i < 12; i++)
        {
            var other = await Food(_alice, $"Food {i}", new(100, 1, 1, 1));
            await Eat(_alice, Today.AddDays(-1), other, 100);
            await Eat(_alice, Today, other, 100);
        }
        var pens = (await Create(_alice).Execute(
            new CreateFoodInput("Witte pens", null, new(240, 12, 6, 19), [new ServingSizeData("witte pens", 100)]))).Food;
        await Log(_alice).Execute(new LogFoodEntryInput(Today, null, pens.Id, 200, "witte pens", 2));

        var last = (await Recent(_alice).Execute(new GetRecentFoodsInput(Today))).Foods.Single(r => r.Food.Id == pens.Id);

        Assert.Equal((200m, "witte pens", (decimal?)2), (last.Grams, last.ServingName, last.ServingCount));
    }

    [Fact]
    public async Task RecentFoods_LeaveOutOldDaysDeletedFoodsAndOtherUsers()
    {
        var oats = await Food(_alice, "Oats", new(370, 13, 60, 7));
        var gone = await Food(_alice, "Gone", new(100, 1, 1, 1));
        await Eat(_alice, Today.AddDays(-GetRecentFoods.Days), oats, 50);
        await Eat(_alice, Today, gone, 50);
        await Delete(_alice).Execute(new DeleteFoodInput(gone.Id));

        Assert.Empty((await Recent(_alice).Execute(new GetRecentFoodsInput(Today))).Foods);
        Assert.Empty((await Recent(_bob).Execute(new GetRecentFoodsInput(Today))).Foods);
    }

    [Fact]
    public async Task RecentFoods_ThisWeeksHabitComesBeforeLastMonths()
    {
        var old = await Food(_alice, "Old habit", new(100, 1, 1, 1));
        var now = await Food(_alice, "New habit", new(100, 1, 1, 1));
        for (var day = 22; day <= 27; day++) await Eat(_alice, Today.AddDays(-day), old, 100);
        for (var day = 0; day <= 3; day++) await Eat(_alice, Today.AddDays(-day), now, 100);

        Assert.Equal(["New habit", "Old habit"], (await Recent(_alice).Execute(new GetRecentFoodsInput(Today))).Foods.Select(r => r.Food.Name));
    }

    [Fact]
    public async Task RecentFoods_ARepeatedQuickAddIsAPick_WithItsLastValues()
    {
        Task Quick(int daysAgo, string name, int kcal) =>
            Log(_alice).Execute(new LogFoodEntryInput(Today.AddDays(-daysAgo), Name: name, Nutrients: new(kcal, 1, 2, 3)));
        await Quick(2, "Mayonnaise (estimate, 20 g)", 140);
        await Quick(1, "mayonnaise (estimate, 25 g)", 175);
        await Quick(1, "Birthday cake", 400);   // once is no habit

        var pick = Assert.Single((await Recent(_alice).Execute(new GetRecentFoodsInput(Today, QuickAdds: true))).Foods);

        Assert.Equal(("mayonnaise (estimate, 25 g)", 175m, 100m, "QuickAdd", 2),
            (pick.Food.Name, pick.Food.Per100G.Kcal, pick.Grams, pick.Food.Source, pick.TimesLogged));
        Assert.Empty((await Recent(_alice).Execute(new GetRecentFoodsInput(Today))).Foods);
    }

    // ── Copy ─────────────────────────────────────────────────────────────────

    [Fact]
    public async Task CopyingYesterdaysDinnerEntries_GivesTheSameEntries_AndLeavesYesterdayAlone()
    {
        var rice = await Food(_alice, "Rice", new(130, 2.7m, 28, 0.3m));
        await Eat(_alice, Yesterday, rice, 100);
        var dinner = (await Eat(_alice, Yesterday, rice, 180)).Entry;
        var sauce = (await Log(_alice).Execute(new LogFoodEntryInput(Yesterday, Name: "Sauce", Nutrients: new(90, 1, 5, 7)))).Entry;
        var before = (await Get(_alice).Execute(new GetFoodDayInput(Yesterday))).Day;

        var copy = await Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today, [sauce.Id, dinner.Id], Guid.NewGuid()));

        Assert.Equal(["Rice", "Sauce"], copy.Entries.Select(e => e.Name)); // in the day's order
        Assert.Equal([dinner.Nutrients, sauce.Nutrients], copy.Entries.Select(e => e.Nutrients));
        Assert.Equal(180, copy.Entries[0].Grams);
        Assert.DoesNotContain(copy.Entries, e => before.Entries.Any(b => b.Id == e.Id));
        var after = (await Get(_alice).Execute(new GetFoodDayInput(Yesterday))).Day;
        Assert.Equal(before.Entries.Select(e => (e.Id, e.Nutrients)), after.Entries.Select(e => (e.Id, e.Nutrients)));
        Assert.Equal(before.Totals, after.Totals);
    }

    [Fact]
    public async Task CopyWholeDay_TakesTheFoodsCurrentValues()
    {
        var rice = await Food(_alice, "Rice", new(130, 2.7m, 28, 0.3m));
        await Eat(_alice, Yesterday, rice, 100);
        await Eat(_alice, Yesterday, rice, 200);
        await Update(_alice).Execute(new UpdateFoodInput(rice.Id, "Rice", null, new(150, 3, 32, 0.5m)));

        var copy = await Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today));

        Assert.Equal([100m, 200m], copy.Entries.Select(e => e.Grams!.Value));
        Assert.Equal(150, copy.Entries[0].Nutrients.Kcal);
        Assert.Equal(130, (await Get(_alice).Execute(new GetFoodDayInput(Yesterday))).Day.Entries[0].Nutrients.Kcal);
    }

    [Fact]
    public async Task Copy_RepeatedClientId_CopiesOnce()
    {
        var rice = await Food(_alice, "Rice", new(130, 2.7m, 28, 0.3m));
        await Eat(_alice, Yesterday, rice, 180);
        await Eat(_alice, Yesterday, rice, 20);
        var id = Guid.NewGuid();

        await Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today, ClientId: id));
        var again = await Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today, ClientId: id));

        Assert.Equal(2, again.Day.Entries.Count);
    }

    [Fact]
    public async Task Copy_NothingThereOrAGoneEntry_SaysSo()
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() => Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today)));
        Assert.Equal("There's nothing logged there to copy.", e.Message);

        var rice = await Food(_alice, "Rice", new(130, 2.7m, 28, 0.3m));
        await Eat(_alice, Yesterday, rice, 180);
        var gone = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Copy(_alice).Execute(new CopyFoodEntriesInput(Yesterday, Today, [Guid.NewGuid()])));
        Assert.Equal("Some of those entries aren't on that day anymore.", gone.Message);
    }

    [Fact]
    public void ItemClientIds_AreDistinct_StableAndMatchTheWebApp()
    {
        var group = Guid.Parse("8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2d");
        // Same values as itemClientId in features/food/outbox.test.ts.
        Assert.Equal(Guid.Parse("8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2c"), FoodLogging.ItemClientId(group, 0));
        Assert.Equal(Guid.Parse("8f14e45f-ceea-467f-a8f5-4b3c1e1a0c2f"), FoodLogging.ItemClientId(group, 1));
        Assert.Null(FoodLogging.ItemClientId(null, 0));
        Assert.Equal(30, Enumerable.Range(0, 30).Select(i => FoodLogging.ItemClientId(group, i)).Distinct().Count());
    }

    // ── Saved meals ──────────────────────────────────────────────────────────

    [Fact]
    public async Task LoggingASavedMeal_AddsAllItsEntries_EachEditableOnItsOwn()
    {
        var yoghurt = await Food(_alice, "Yoghurt", new(60, 10, 4, 0.2m));
        var berries = await Food(_alice, "Berries", new(50, 1, 10, 0.3m));
        var bread = await Food(_alice, "Bread", new(250, 10, 40, 4));
        var y = (await Eat(_alice, Yesterday, yoghurt, 250)).Entry;
        var b = (await Eat(_alice, Yesterday, berries, 80)).Entry;
        await Eat(_alice, Yesterday, bread, 60);
        var meal = (await SaveMeal(_alice).Execute(new CreateSavedMealInput("Usual breakfast", Yesterday, [y.Id, b.Id]))).Meal;

        var logged = await LogMeal(_alice).Execute(new LogSavedMealInput(meal.Id, Today, Guid.NewGuid()));

        Assert.Equal(["Yoghurt", "Berries"], logged.Entries.Select(e => e.Name));
        var edited = await UpdateEntry(_alice).Execute(new UpdateFoodEntryInput(Today, logged.Entries[1].Id, Grams: 160));
        Assert.Equal(160, edited.Entry.Grams);
        var day = (await Get(_alice).Execute(new GetFoodDayInput(Today))).Day;
        Assert.Equal(250, day.Entries.Single(e => e.Name == "Yoghurt").Grams);
        Assert.Equal(meal.Totals.Kcal, logged.Entries.Sum(e => e.Nutrients.Kcal));
    }

    [Fact]
    public async Task SavedMeal_KeepsWorking_WhenAFoodIsDeleted_AndIsTheOwnersOnly()
    {
        var yoghurt = await Food(_alice, "Yoghurt", new(60, 10, 4, 0.2m));
        await Eat(_alice, Yesterday, yoghurt, 250);
        await Log(_alice).Execute(new LogFoodEntryInput(Yesterday, Name: "Coffee", Nutrients: new(5, 0, 1, 0)));
        var meal = (await SaveMeal(_alice).Execute(new CreateSavedMealInput("Usual", Yesterday))).Meal;
        await Delete(_alice).Execute(new DeleteFoodInput(yoghurt.Id));

        var logged = await LogMeal(_alice).Execute(new LogSavedMealInput(meal.Id, Today));

        Assert.Equal(150, logged.Entries[0].Nutrients.Kcal);
        Assert.Null(logged.Entries[1].FoodId);
        await Assert.ThrowsAsync<SavedMealNotFoundException>(() => LogMeal(_bob).Execute(new LogSavedMealInput(meal.Id, Today)));
        await Assert.ThrowsAsync<SavedMealNotFoundException>(() => DeleteMeal(_bob).Execute(new DeleteSavedMealInput(meal.Id)));
        Assert.Empty((await SavedMeals(_bob).Execute(new ListSavedMealsInput())).Meals);

        await DeleteMeal(_alice).Execute(new DeleteSavedMealInput(meal.Id));
        Assert.Empty((await SavedMeals(_alice).Execute(new ListSavedMealsInput())).Meals);
        Assert.Equal(2, (await Get(_alice).Execute(new GetFoodDayInput(Today))).Day.Entries.Count);
    }

    [Fact]
    public async Task SavedMeal_RepeatedClientId_LogsOnce()
    {
        var yoghurt = await Food(_alice, "Yoghurt", new(60, 10, 4, 0.2m));
        await Eat(_alice, Yesterday, yoghurt, 250);
        var meal = (await SaveMeal(_alice).Execute(new CreateSavedMealInput("Usual", Yesterday))).Meal;
        var id = Guid.NewGuid();

        await LogMeal(_alice).Execute(new LogSavedMealInput(meal.Id, Today, id));
        var again = await LogMeal(_alice).Execute(new LogSavedMealInput(meal.Id, Today, id));

        Assert.Single(again.Day.Entries);
    }

    [Fact]
    public async Task SavingAnEmptyMeal_SaysSo()
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            SaveMeal(_alice).Execute(new CreateSavedMealInput("Usual", Today)));
        Assert.Equal("Log something first, then save it.", e.Message);
    }

    // ── Recipes ──────────────────────────────────────────────────────────────

    private async Task<(FoodData Recipe, FoodData Pasta)> Bolognese(UserId u)
    {
        var pasta = await Food(u, "Pasta", new(350, 12, 70, 2));       // 500 g → 1750 kcal
        var mince = await Food(u, "Mince", new(250, 20, 0, 18));       // 400 g → 1000 kcal
        var tomato = await Food(u, "Tomatoes", new(20, 1, 4, 0));      // 800 g →  160 kcal
        var oil = await Food(u, "Olive oil", new(900, 0, 0, 100));     //  10 g →   90 kcal
        var recipe = (await CreateRecipe(u).Execute(new CreateRecipeInput("Bolognese",
            [new(pasta.Id, 500), new(mince.Id, 400), new(tomato.Id, 800), new(oil.Id, 10)], CookedGrams: 1200))).Food;
        return (recipe, pasta);
    }

    [Fact]
    public async Task Recipe_FourIngredientsCooked1200g_Logging300gGivesAQuarter()
    {
        var (recipe, _) = await Bolognese(_alice);

        Assert.Equal("Recipe", recipe.Source);
        Assert.Equal(1200, recipe.Recipe!.TotalGrams);
        Assert.Equal(4, recipe.Recipe.Ingredients.Count);
        var entry = (await Eat(_alice, Today, recipe, 300)).Entry;
        Assert.Equal(3000m / 4, entry.Nutrients.Kcal);
        // Protein: 60 + 80 + 8 + 0 = 148 g in the pot; values per 100 g are kept to 0.1, so a quarter is 37 within rounding.
        Assert.Equal(37m, entry.Nutrients.ProteinG, 0);
    }

    [Fact]
    public async Task Recipe_WhenAnIngredientChanges_UsesTheNewValuesNextTime_EarlierEntriesKeepTheirs()
    {
        var (recipe, pasta) = await Bolognese(_alice);
        var first = (await Eat(_alice, Yesterday, recipe, 300)).Entry;

        await Update(_alice).Execute(new UpdateFoodInput(pasta.Id, "Pasta", null, new(398, 12, 70, 2))); // +240 kcal in the pot
        var second = (await Eat(_alice, Today, recipe, 300)).Entry;

        Assert.Equal(750, first.Nutrients.Kcal);
        Assert.Equal(810, second.Nutrients.Kcal);
        Assert.Equal(750, (await Get(_alice).Execute(new GetFoodDayInput(Yesterday))).Day.Entries[0].Nutrients.Kcal);
    }

    [Fact]
    public async Task Recipe_WithServings_AddsAServingPortion()
    {
        var rice = await Food(_alice, "Rice", new(130, 2.7m, 28, 0.3m));
        var recipe = (await CreateRecipe(_alice).Execute(new CreateRecipeInput("Rice pot", [new(rice.Id, 600)], Servings: 4))).Food;

        Assert.Equal([new ServingSizeData("serving", 150)], recipe.Servings);
        Assert.Equal(130, recipe.Per100G.Kcal);
    }

    [Fact]
    public async Task Recipe_CanBeChanged_ButNotLikeAPlainFood()
    {
        var (recipe, pasta) = await Bolognese(_alice);

        var changed = (await UpdateRecipe(_alice).Execute(new UpdateRecipeInput(recipe.Id, "Pasta only", [new(pasta.Id, 500)]))).Food;
        Assert.Equal(350, changed.Per100G.Kcal);
        Assert.Null(changed.Recipe!.CookedGrams);

        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Update(_alice).Execute(new UpdateFoodInput(recipe.Id, "x", null, new(1, 1, 1, 1))));
        Assert.Equal("A recipe's values come from its ingredients; change those instead.", e.Message);
    }

    [Fact]
    public async Task Recipe_Invalid_SaysWhy()
    {
        var (recipe, pasta) = await Bolognese(_alice);
        var bobsFood = await Food(_bob, "Bob's", new(100, 1, 1, 1));

        async Task<string> Fails(CreateRecipeInput input) =>
            (await Assert.ThrowsAsync<InvalidNutritionException>(() => CreateRecipe(_alice).Execute(input))).Message;

        Assert.Equal("Add at least one ingredient.", await Fails(new("Empty", [])));
        Assert.Equal("A recipe can't be an ingredient of another recipe.", await Fails(new("Nested", [new(recipe.Id, 100)])));
        Assert.StartsWith("With that cooked weight", await Fails(new("Dry", [new(pasta.Id, 500)], CookedGrams: 100)));
        await Assert.ThrowsAsync<FoodNotFoundException>(() =>
            CreateRecipe(_alice).Execute(new CreateRecipeInput("Theft", [new(bobsFood.Id, 100)])));
    }
}
