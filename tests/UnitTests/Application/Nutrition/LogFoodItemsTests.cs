using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Searching and logging food by name, as the MCP tools do (#132).</summary>
public sealed class LogFoodItemsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private StubCurrentUser Me => StubCurrentUser.With(_user.Id);

    private async Task<Food> Food(string name, string? brand = null)
    {
        var food = Bloom.Domain.Nutrition.Food.Create(_user.Id, name, brand, Nutrients.Create(100, 10, 10, 2));
        await FoodRepository.Save(food);
        return food;
    }

    private Task<LogFoodItemsOutput> Log(params FoodItemRequest[] items) =>
        new LogFoodItems(new ListSavedMeals(UnitOfWork, Me), new GetRecentFoods(UnitOfWork, Me), new ListFoods(UnitOfWork, Me),
                UnitOfWork, Me, CreateLogger<LogFoodItems>())
            .Execute(new LogFoodItemsInput(items, Today));

    private async Task<int> Entries() => (await FoodDayRepository.OnDate(_user.Id, Today))?.Entries.Count ?? 0;

    [Fact]
    public async Task A_food_id_and_grams_are_logged()
    {
        var egg = await Food("Egg");

        var output = await Log(new FoodItemRequest(FoodId: egg.Id.Value, Grams: 150));

        Assert.Equal(["Egg"], output.Logged);
        Assert.Equal(1, await Entries());
    }

    [Fact]
    public async Task An_ambiguous_name_returns_both_and_logs_nothing()
    {
        await Food("Yoghurt", "Alpro");
        await Food("Yoghurt", "Danone");
        await Food("Egg");

        var output = await Log(new FoodItemRequest(Name: "Egg", Grams: 60), new FoodItemRequest(Name: "yoghurt", Grams: 100));

        Assert.Equal(2, Assert.Single(output.Unclear).Candidates.Count);
        Assert.Empty(output.Logged);
        Assert.Equal(0, await Entries());
    }

    [Fact]
    public async Task One_bad_item_logs_nothing_and_a_retry_logs_each_once()
    {
        var egg = await Food("Egg");
        var day = FoodDay.Create(_user.Id, Today.AddDays(-60));
        day.LogFood(null, await Food("Breakfast bar"), 40);
        var breakfast = SavedMeal.Create(_user.Id, "Breakfast", day.Entries.Select(MealItem.From));
        await SavedMealRepository.Save(breakfast);
        FoodItemRequest[] good = [new(FoodId: egg.Id.Value, Grams: 60), new(SavedMealId: breakfast.Id.Value)];

        await Assert.ThrowsAsync<InvalidNutritionException>(() => Log([.. good, new FoodItemRequest(Name: "Coffee", Kcal: -5)]));
        Assert.Equal(0, await Entries());

        var output = await Log([.. good, new FoodItemRequest(Name: "Coffee", Kcal: 5)]);
        Assert.Equal(["Egg", "Breakfast", "Coffee"], output.Logged);
        Assert.Equal(3, await Entries());
    }

    [Fact]
    public async Task Searching_returns_the_saved_meal_first()
    {
        var day = FoodDay.Create(_user.Id, Today.AddDays(-60));
        day.LogFood(null, await Food("Breakfast bar"), 40);
        await SavedMealRepository.Save(SavedMeal.Create(_user.Id, "Breakfast", day.Entries.Select(MealItem.From)));

        var found = await new SearchMyFoods(new ListSavedMeals(UnitOfWork, Me), new GetRecentFoods(UnitOfWork, Me), new ListFoods(UnitOfWork, Me))
            .Execute(new SearchMyFoodsInput("breakfast", Today));

        Assert.Equal("Breakfast", Assert.Single(found.Meals).Name);
    }
}
