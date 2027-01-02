using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>What to buy for the food planned from now on.</summary>
public sealed class GetShoppingListTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);
    private static readonly DateTimeOffset Now = new(2026, 12, 7, 14, 0, 0, TimeSpan.Zero);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private async Task<Food> Food(string name, params ServingSize[] servings)
    {
        var food = Bloom.Domain.Nutrition.Food.Create(_user.Id, name, null, Nutrients.Create(100, 10, 10, 2), servings);
        await FoodRepository.Save(food);
        return food;
    }

    private async Task Plan(int inDays, Action<FoodDay, DateTime> log, int hour = 18)
    {
        var date = Today.AddDays(inDays);
        var day = await FoodDayRepository.OnDate(_user.Id, date) ?? FoodDay.Create(_user.Id, date);
        log(day, date.ToDateTime(new TimeOnly(hour, 0), DateTimeKind.Utc));
        await FoodDayRepository.Save(day);
    }

    private async Task<IReadOnlyList<ShoppingItemData>> List(int days = 7, bool on = true)
    {
        _user.UpdatePreferences(new PreferenceChanges { NutritionModule = on });
        await UserRepository.Save(_user);
        return (await new GetShoppingList(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetShoppingListInput(Today, Now, days))).Items;
    }

    [Fact]
    public async Task The_same_food_adds_up_and_what_is_eaten_already_is_left_out()
    {
        var rice = await Food("Rice");
        await Plan(0, (d, at) => d.LogFood(null, rice, 500, at: at), hour: 12);
        await Plan(0, (d, at) => d.LogFood(null, rice, 100, at: at));
        await Plan(2, (d, at) => d.LogFood(null, rice, 150, at: at));
        await Plan(9, (d, at) => d.LogFood(null, rice, 900, at: at));

        var item = Assert.Single(await List());

        Assert.Equal(("Rice", 250m, Today.AddDays(2)), (item.Name, item.Grams, item.Until));
    }

    [Fact]
    public async Task A_recipe_becomes_its_ingredients_for_the_amount_planned_with_the_same_food_logged_alone()
    {
        var onion = await Food("Onion", ServingSize.Create("1 medium", 100));
        var beef = await Food("Beef");
        var stew = Bloom.Domain.Nutrition.Food.CreateRecipe(_user.Id, "Stew",
            [RecipeIngredient.Create(onion, 200, "1 medium", 2), RecipeIngredient.Create(beef, 600)], 400, 4);
        await FoodRepository.Save(stew);
        await Plan(1, (d, at) => d.LogFood(null, stew, 200, at: at));
        await Plan(1, (d, at) => d.LogFood(null, onion, 100, "1 medium", 1, at));

        var items = await List();

        Assert.Equal(["Beef", "Onion"], items.Select(i => i.Name));
        Assert.Equal(300m, items[0].Grams);
        Assert.Equal((200m, "1 medium", 2m), (items[1].Grams, items[1].ServingName, items[1].ServingCount));
    }

    [Fact]
    public async Task Different_portions_of_a_food_are_only_grams()
    {
        var bread = await Food("Bread", ServingSize.Create("1 slice", 30));
        await Plan(1, (d, at) => d.LogFood(null, bread, 60, "1 slice", 2, at));
        await Plan(2, (d, at) => d.LogFood(null, bread, 50, at: at));

        var item = Assert.Single(await List());

        Assert.Equal((110m, null, null), (item.Grams, item.ServingName, item.ServingCount));
    }

    [Fact]
    public async Task A_quick_add_is_listed_by_name()
    {
        await Plan(1, (d, at) => d.QuickAdd(null, "Pizza", Nutrients.Create(900, 30, 90, 40), at));

        var item = Assert.Single(await List());

        Assert.Equal(("pizza", "Pizza", null), (item.Key, item.Name, item.Grams));
    }

    [Fact]
    public async Task With_nutrition_off_it_is_empty()
    {
        var rice = await Food("Rice");
        await Plan(1, (d, at) => d.LogFood(null, rice, 100, at: at));

        Assert.Empty(await List(on: false));
    }
}
