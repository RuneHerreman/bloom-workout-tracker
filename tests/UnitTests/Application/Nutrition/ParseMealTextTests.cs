using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Infrastructure.MealText;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>A meal typed in words onto the plate (#135).</summary>
public sealed class ParseMealTextTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private async Task<Food> Food(string name, params ServingSize[] servings)
    {
        var food = Bloom.Domain.Nutrition.Food.Create(_user.Id, name, null, Nutrients.Create(100, 10, 10, 2), servings);
        await FoodRepository.Save(food);
        return food;
    }

    private async Task<IReadOnlyList<ParsedPartData>> Parse(string text, bool on = true)
    {
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = on });
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me));
        return (await useCase.Execute(new ParseMealTextInput(text, Today))).Parts;
    }

    [Fact]
    public async Task Eggs_and_a_slice_of_bread_land_with_their_amounts()
    {
        await Food("Egg", ServingSize.Create("egg", 60));
        await Food("Wholegrain bread", ServingSize.Create("slice", 35));

        var parts = await Parse("2 eggs and 1 slice of wholegrain bread");

        Assert.Equal([("Egg", 120m, "egg", 2m), ("Wholegrain bread", 35m, "slice", 1m)],
            parts.Select(p => p.Items[0]).Select(i => (i.Name, i.Grams!.Value, i.ServingName!, i.ServingCount!.Value)));
    }

    [Fact]
    public async Task Without_an_amount_it_takes_your_usual_one()
    {
        var yoghurt = await Food("Yoghurt");
        var day = FoodDay.Create(_user.Id, Today.AddDays(-1));
        day.LogFood(null, yoghurt, 250);
        await FoodDayRepository.Save(day);

        Assert.Equal(250, Assert.Single(await Parse("yoghurt")).Items[0].Grams);
    }

    [Fact]
    public async Task A_saved_meals_name_brings_its_foods()
    {
        var day = FoodDay.Create(_user.Id, Today.AddDays(-60));
        day.LogFood(null, await Food("Egg"), 120);
        day.LogFood(null, await Food("Toast"), 40);
        await SavedMealRepository.Save(SavedMeal.Create(_user.Id, "Breakfast", day.Entries.Select(MealItem.From)));

        var part = Assert.Single(await Parse("breakfast"));

        Assert.Equal(["Egg", "Toast"], part.Items.Select(i => i.Name));
    }

    [Fact]
    public async Task A_part_with_no_match_stays_to_search_for()
    {
        await Food("Egg");

        var parts = await Parse("an egg, dragon fruit");

        Assert.Equal(("Egg", (string?)null, "dragon fruit"), (parts[0].Match, parts[1].Match, parts[1].Name));
        Assert.Empty(parts[1].Items);
    }

    [Fact]
    public async Task With_the_setting_off_nothing_is_matched()
    {
        await Food("Egg");

        Assert.Empty(await Parse("egg", on: false));
    }

    [Theory]
    [InlineData("150g chicken breast", "chicken breast", 150, "g")]
    [InlineData("half a banana", "banana", 0.5, null)]
    [InlineData("1/2 cup of oats", "oats", 0.5, "cup")]
    [InlineData("1.5 l milk", "milk", 1500, "ml")]
    public void Amounts_and_units_are_read(string text, string name, double quantity, string? unit)
    {
        var part = Assert.Single(new RuleBasedMealTextParser().Parse(text));

        Assert.Equal((name, (decimal)quantity, unit), (part.Name, part.Quantity!.Value, part.Unit));
    }
}
