using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>#216: the recipe and meal editor.</summary>
public sealed class RecipeAndMealEditorTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 5);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly UserId _bob = Bloom.Domain.Shared.EntityId.New<UserId>();

    private CreateFood Create(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateFood>());
    private DeleteFood Delete(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<DeleteFood>());
    private LogFoodEntry Log(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<LogFoodEntry>());
    private GetFoodDay Get(UserId u) => new(UnitOfWork, StubCurrentUser.With(u));
    private CreateRecipe NewRecipe(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateRecipe>());
    private UpdateRecipe ChangeRecipe(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<UpdateRecipe>());
    private CreateSavedMeal NewMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<CreateSavedMeal>());
    private UpdateSavedMeal ChangeMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<UpdateSavedMeal>());
    private LogSavedMeal LogMeal(UserId u) => new(UnitOfWork, StubCurrentUser.With(u), CreateLogger<LogSavedMeal>());

    private async Task<FoodData> Food(UserId u, string name, decimal kcal, params ServingSizeData[] servings) =>
        (await Create(u).Execute(new CreateFoodInput(name, null, new(kcal, 10, 10, 5), servings))).Food;

    [Fact]
    public async Task Recipe_1000gCooked800g_ValuesAreTheTotalsDividedBy8_LoggedByGramsOrServing()
    {
        var pasta = await Food(_alice, "Pasta", 350);
        var sauce = await Food(_alice, "Sauce", 100);

        var recipe = (await NewRecipe(_alice).Execute(new CreateRecipeInput(
            "Bake", [new(pasta.Id, 600), new(sauce.Id, 400)], CookedGrams: 800, Servings: 4))).Food;
        var byGrams = (await Log(_alice).Execute(new LogFoodEntryInput(Today, null, recipe.Id, 100))).Entry;
        var byServing = (await Log(_alice).Execute(new LogFoodEntryInput(Today, null, recipe.Id, 200, "serving", 1))).Entry;

        Assert.Equal((600 * 3.5m + 400 * 1m) / 8, recipe.Per100G.Kcal);
        Assert.Equal(recipe.Per100G.Kcal, byGrams.Nutrients.Kcal);
        Assert.Equal(200, Assert.Single(recipe.Servings).Grams);
        Assert.Equal(recipe.Per100G.Kcal * 2, byServing.Nutrients.Kcal);
    }

    [Fact]
    public async Task Recipe_StepsAreSavedInOrder_AndCanBeEditedReorderedAndRemoved()
    {
        var oats = await Food(_alice, "Oats", 370);
        var created = (await NewRecipe(_alice).Execute(new CreateRecipeInput(
            "Porridge", [new(oats.Id, 100)], Description: " Warm ", Steps: ["Boil", " ", "Stir", "Serve"], Icon: "🥣"))).Food;

        Assert.Equal(["Boil", "Stir", "Serve"], created.Recipe!.Steps);
        Assert.Equal("Warm", created.Recipe.Description);
        Assert.Equal("🥣", created.Icon);

        var changed = (await ChangeRecipe(_alice).Execute(new UpdateRecipeInput(
            created.Id, "Porridge", [new(oats.Id, 100)], Steps: ["Serve", "Boil milk"]))).Food;

        Assert.Equal(["Serve", "Boil milk"], changed.Recipe!.Steps);
        Assert.Null(changed.Recipe.Description);
    }

    [Fact]
    public async Task Recipe_KeepsAPortion_AndAnIngredientDeletedSince()
    {
        var bread = await Food(_alice, "Bread", 250, new ServingSizeData("slice", 40));
        var butter = await Food(_alice, "Butter", 700);
        var recipe = (await NewRecipe(_alice).Execute(new CreateRecipeInput(
            "Toast", [new(bread.Id, 80, "slice", 2), new(butter.Id, 10)]))).Food;
        await Delete(_alice).Execute(new DeleteFoodInput(butter.Id));

        var changed = (await ChangeRecipe(_alice).Execute(new UpdateRecipeInput(
            recipe.Id, "Toast", [new(bread.Id, 120, "slice", 3), new(butter.Id, 20)]))).Food;

        var ingredients = changed.Recipe!.Ingredients;
        Assert.Equal(("slice", (decimal?)3), (ingredients[0].ServingName, ingredients[0].ServingCount));
        Assert.Equal(("Butter", 20m, 700m), (ingredients[1].Name, ingredients[1].Grams, ingredients[1].Per100G.Kcal));
    }

    [Fact]
    public async Task Recipe_TooLongTexts_SayWhy()
    {
        var oats = await Food(_alice, "Oats", 370);
        Task Save(string? description = null, string[]? steps = null) => NewRecipe(_alice).Execute(
            new CreateRecipeInput("Porridge", [new(oats.Id, 100)], Description: description, Steps: steps));

        await Assert.ThrowsAsync<InvalidNutritionException>(() => Save(description: new string('a', 1001)));
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Save(steps: [new string('a', 501)]));
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Save(steps: Enumerable.Repeat("x", 31).ToArray()));
    }

    [Fact]
    public async Task Meal_CanBeChanged_AndDaysLoggedBeforeKeepTheirValues()
    {
        var oats = await Food(_alice, "Oats", 370);
        var milk = await Food(_alice, "Milk", 50, new ServingSizeData("glass", 200));
        var meal = (await NewMeal(_alice).Execute(new CreateSavedMealInput(
            "Breakfast", Today, Foods: [new(oats.Id, 100)], Icon: "🥣", Description: "Weekdays"))).Meal;
        await LogMeal(_alice).Execute(new LogSavedMealInput(meal.Id, Today));

        var changed = (await ChangeMeal(_alice).Execute(new UpdateSavedMealInput(
            meal.Id, "Big breakfast", [new(milk.Id, 400, "glass", 2), new(Keep: 0)], "🥛", "Weekends"))).Meal;
        var day = (await Get(_alice).Execute(new GetFoodDayInput(Today))).Day;

        Assert.Equal(("Big breakfast", "🥛", "Weekends"), (changed.Name, changed.Icon, changed.Description));
        Assert.Equal(["Milk", "Oats"], changed.Items.Select(i => i.Name));
        Assert.Equal(("glass", (decimal?)2), (changed.Items[0].ServingName, changed.Items[0].ServingCount));
        Assert.Equal(570, changed.Totals.Kcal);
        Assert.Equal(370, day.Totals.Kcal);
    }

    [Fact]
    public async Task Meal_KeepsAQuickAdd_AndIsTheOwnersOnly()
    {
        await Log(_alice).Execute(new LogFoodEntryInput(Today, Name: "Coffee", Nutrients: new(5, 0, 1, 0)));
        var meal = (await NewMeal(_alice).Execute(new CreateSavedMealInput("Coffee break", Today))).Meal;
        var bobs = await Food(_bob, "Theirs", 100);

        var changed = (await ChangeMeal(_alice).Execute(new UpdateSavedMealInput(meal.Id, "Break", [new(Keep: 0)]))).Meal;

        Assert.Equal(5, changed.Totals.Kcal);
        await Assert.ThrowsAsync<SavedMealNotFoundException>(() =>
            ChangeMeal(_bob).Execute(new UpdateSavedMealInput(meal.Id, "Mine now", [new(Keep: 0)])));
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            ChangeMeal(_alice).Execute(new UpdateSavedMealInput(meal.Id, "Break", [new(bobs.Id, 100)])));
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            ChangeMeal(_alice).Execute(new UpdateSavedMealInput(meal.Id, "Break", [new(Keep: 4)])));
        await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            ChangeMeal(_alice).Execute(new UpdateSavedMealInput(meal.Id, "Break", [])));
    }
}
