using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>#290: saving, scaling, swapping, fitting and logging meals and recipes by name, as the MCP tools do.</summary>
public sealed class MealsByTalkingTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);
    private readonly UserId _me = Bloom.Domain.Shared.EntityId.New<UserId>();

    private StubCurrentUser Me => StubCurrentUser.With(_me);
    private ListFoods Foods => new(UnitOfWork, Me);
    private ListSavedMeals Meals => new(UnitOfWork, Me);
    private GetRecentFoods Recent => new(UnitOfWork, Me);
    private UpdateRecipe ChangeRecipe => new(UnitOfWork, Me, CreateLogger<UpdateRecipe>());
    private UpdateSavedMeal ChangeMeal => new(UnitOfWork, Me, CreateLogger<UpdateSavedMeal>());

    private SaveRecipe SaveRecipe => new(Foods, Recent, new CreateRecipe(UnitOfWork, Me, CreateLogger<CreateRecipe>()), ChangeRecipe);
    private SaveMeal SaveMeal => new(Foods, Meals, Recent, new CreateSavedMeal(UnitOfWork, Me, CreateLogger<CreateSavedMeal>()), ChangeMeal);
    private ScaleMeal Scale => new(Foods, Meals, ChangeRecipe, ChangeMeal);
    private SwapIngredient Swap => new(Foods, Meals, ChangeRecipe, ChangeMeal);
    private LogMealOnDays LogOnDays => new(Foods, Meals, new LogSavedMeal(UnitOfWork, Me, CreateLogger<LogSavedMeal>()),
        new LogFoodEntry(UnitOfWork, Me, CreateLogger<LogFoodEntry>()));
    private FitMeal Fit => new(Foods, Meals, Recent, new GetFoodDay(UnitOfWork, Me),
        new GetNutritionTargets(UnitOfWork, Me, new FakeTrainingDaysQuery([])));

    private async Task<FoodData> Food(string name, decimal kcal, decimal protein, decimal carbs, decimal fat, params ServingSizeData[] servings) =>
        (await new CreateFood(UnitOfWork, Me, CreateLogger<CreateFood>()).Execute(new CreateFoodInput(name, null, new(kcal, protein, carbs, fat), servings))).Food;

    private async Task<FoodData> Oats() => (await SaveOats()).Recipe!;

    private async Task<SaveRecipeOutput> SaveOats()
    {
        await Food("Oats", 370, 13, 60, 7);
        await Food("Milk", 46, 3.4m, 4.8m, 1.5m);
        await Food("Whey", 400, 80, 8, 6, new ServingSizeData("scoop", 30));
        return (await SaveRecipe.Execute(new SaveRecipeInput("Overnight oats",
            [new(Name: "oats", Grams: 80), new(Name: "milk", Grams: 250), new(Name: "whey", ServingName: "scoop")], Today, Servings: 4)));
    }

    [Fact]
    public async Task SaveRecipe_ByNamesAndAPortion_MakesFourServingsWithValuesPerServing()
    {
        var output = await SaveOats();

        var recipe = output.Recipe!;
        Assert.Equal(4, recipe.Recipe!.Servings);
        Assert.Equal(30, recipe.Recipe.Ingredients.Single(i => i.Name == "Whey").Grams);
        Assert.Equal((double)((80 * 3.7m + 250 * 0.46m + 30 * 4m) / 4), (double)output.PerServing!.Kcal, 0.5);
        Assert.Equal((double)((80 * 0.13m + 250 * 0.034m + 30 * 0.8m) / 4), (double)output.PerServing.ProteinG, 0.5);
    }

    [Fact]
    public async Task SaveRecipe_AnUnclearName_SavesNothingAndReturnsTheCandidates()
    {
        await Food("Milk whole", 64, 3.3m, 4.7m, 3.6m);
        await Food("Milk skimmed", 35, 3.4m, 5, 0.1m);
        await Food("Oats", 370, 13, 60, 7);

        var output = await SaveRecipe.Execute(new SaveRecipeInput("Oats", [new(Name: "oats", Grams: 80), new(Name: "milk", Grams: 250)], Today));

        Assert.Null(output.Recipe);
        Assert.Equal(2, Assert.Single(output.Unclear).Candidates.Count);
        Assert.DoesNotContain((await Foods.Execute(new ListFoodsInput())).Foods, f => f.Recipe is not null);
    }

    [Fact]
    public async Task ScaleMeal_ARecipeForFourMadeForTwo_EveryIngredientHalvesAndAServingStays()
    {
        var recipe = await Oats();

        var scaled = (await Scale.Execute(new ScaleMealInput(Name: "Overnight oats", Servings: 2))).Recipe!;

        Assert.Equal(2, scaled.Recipe!.Servings);
        Assert.Equal(recipe.Recipe!.Ingredients.Select(i => i.Grams / 2), scaled.Recipe.Ingredients.Select(i => i.Grams));
        Assert.Equal((double)(recipe.Per100G.Kcal * recipe.Recipe.TotalGrams / 4), (double)(scaled.Per100G.Kcal * scaled.Recipe.TotalGrams / 2), 1.0);
    }

    [Fact]
    public async Task ScaleMeal_ASavedMealByAFactor_EveryFoodScales()
    {
        await Food("Bread", 250, 9, 45, 3);
        await SaveMeal.Execute(new SaveMealInput("Toast", [new(Name: "bread", Grams: 70)], Today));

        var scaled = (await Scale.Execute(new ScaleMealInput(Name: "toast", Factor: 1.5m))).Meal!;

        Assert.Equal(105, Assert.Single(scaled.Items).Grams);
    }

    [Fact]
    public async Task SwapIngredient_RiceForPotatoesKeepingProtein_ProteinStaysAndKcalAndCarbsChangeAreSaid()
    {
        await Food("Chicken", 165, 31, 0, 3.6m);
        await Food("Rice", 130, 2.7m, 28, 0.3m);
        await Food("Potatoes", 77, 2, 17, 0.1m);
        await SaveMeal.Execute(new SaveMealInput("Dinner", [new(Name: "chicken", Grams: 150), new(Name: "rice", Grams: 200)], Today));

        var swapped = await Swap.Execute(new SwapIngredientInput("rice", new IngredientRequest(Name: "potatoes"), Name: "dinner"));

        Assert.Empty(swapped.Unclear);
        Assert.InRange(swapped.After!.ProteinG, swapped.Before!.ProteinG * 0.95m, swapped.Before.ProteinG * 1.05m);
        Assert.Equal(swapped.After.CarbsG - swapped.Before.CarbsG, swapped.Difference!.CarbsG);
        Assert.Contains(swapped.Changes, c => c.StartsWith("Rice 200 g → Potatoes", StringComparison.Ordinal));
        Assert.Equal(["Chicken", "Potatoes"], swapped.Meal!.Items.Select(i => i.Name));
    }

    [Fact]
    public async Task FitMeal_60gProteinAnd700Kcal_OnlyMyFoodsWithin10Percent_NothingSaved()
    {
        await Food("Oats", 370, 13, 60, 7);
        await Food("Skyr", 60, 11, 4, 0.2m);

        var fit = await Fit.Execute(new FitMealInput(Today, [new(Name: "oats"), new(Name: "skyr")], Kcal: 700, ProteinG: 60));

        Assert.All(fit.OffPercent.Values, o => Assert.True(o <= 10, $"{o}% off"));
        Assert.Equal(["Oats", "Skyr"], fit.Foods.Select(f => f.Name));
        Assert.Empty((await Meals.Execute(new ListSavedMealsInput())).Meals);
    }

    [Fact]
    public async Task LogMealOnDays_ASavedMealOnMondayAndWednesday_BothDaysHaveIt()
    {
        await Food("Bread", 250, 9, 45, 3);
        await SaveMeal.Execute(new SaveMealInput("Toast", [new(Name: "bread", Grams: 70)], Today));
        DateOnly monday = new(2026, 12, 7), wednesday = new(2026, 12, 9);

        var logged = await LogOnDays.Execute(new LogMealOnDaysInput([wednesday, monday], Name: "toast", Time: new TimeOnly(8, 0), UtcOffset: TimeSpan.FromHours(1)));

        Assert.Equal([monday, wednesday], logged.Dates);
        foreach (var day in new[] { monday, wednesday })
        {
            var entry = Assert.Single((await FoodDayRepository.OnDate(_me, day))!.Entries);
            Assert.Equal(new DateTime(day, new TimeOnly(7, 0), DateTimeKind.Utc), entry.LoggedAt);
        }
    }

    [Fact]
    public async Task LogMealOnDays_ARecipeByTheServing_ThenScaled_TheLoggedEntryKeepsItsValues()
    {
        var recipe = await Oats();
        await LogOnDays.Execute(new LogMealOnDaysInput([Today], Id: recipe.Id));
        var before = Assert.Single((await FoodDayRepository.OnDate(_me, Today))!.Entries).Nutrients.Kcal;

        await Scale.Execute(new ScaleMealInput(Id: recipe.Id, Factor: 2));

        Assert.Equal(before, Assert.Single((await FoodDayRepository.OnDate(_me, Today))!.Entries).Nutrients.Kcal);
    }

    [Fact]
    public async Task LogMealOnDays_AnUnclearName_LogsNothing()
    {
        await Food("Bread", 250, 9, 45, 3);
        await SaveMeal.Execute(new SaveMealInput("Toast plain", [new(Name: "bread", Grams: 70)], Today));
        await SaveMeal.Execute(new SaveMealInput("Toast double", [new(Name: "bread", Grams: 140)], Today));

        var logged = await LogOnDays.Execute(new LogMealOnDaysInput([Today], Name: "toast"));

        Assert.Equal(2, Assert.Single(logged.Unclear).Candidates.Count);
        Assert.Null(await FoodDayRepository.OnDate(_me, Today));
    }

}
