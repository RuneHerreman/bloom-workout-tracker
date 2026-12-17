using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Infrastructure.MealText;
using Microsoft.Extensions.Logging.Abstractions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>A meal typed in words onto the plate (#135).</summary>
public sealed class ParseMealTextTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 7);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private readonly StubGenericFoods _generic = new("Chicken, breast, cooked", "Rice, white, cooked", "Broccoli, raw");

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
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            _generic, NullLogger<ParseMealText>.Instance);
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
    public async Task Foods_never_logged_land_as_generic_ones_with_the_amount_written()
    {
        var parts = await Parse("200 g chicken, rice and broccoli");

        Assert.Equal(["Chicken, breast, cooked", "Rice, white, cooked", "Broccoli, raw"], parts.Select(p => p.Match));
        Assert.Equal([200m, 100m, 100m], parts.Select(p => p.Generic[0].Grams));
        Assert.Empty(await FoodRepository.ForUser(_user.Id, null, 10));
    }

    [Fact]
    public async Task Your_own_food_wins_over_a_generic_one()
    {
        await Food("Rice");

        var part = Assert.Single(await Parse("rice"));

        Assert.Equal(("Rice", 0), (part.Match, part.Generic.Count));
        Assert.Equal(0, _generic.Calls);
    }

    [Fact]
    public async Task With_the_food_database_down_your_own_foods_still_match()
    {
        await Food("Egg");
        _generic.Down = true;

        var parts = await Parse("egg, rice, broccoli");

        Assert.Equal(["Egg", null, null], parts.Select(p => p.Match));
        Assert.Equal(1, _generic.Calls);
    }

    [Theory]
    [InlineData("kipfilet en rijst")]
    [InlineData("poulet avec riz")]
    public void Dutch_and_French_joining_words_split_parts(string text) =>
        Assert.Equal(2, new RuleBasedMealTextParser().Parse(text).Count);

    [Fact]
    public void A_decimal_comma_does_not_split_a_part() =>
        Assert.Equal([("melk", 1500m), ("rijst", 200m), ("ei", 2m)],
            new RuleBasedMealTextParser().Parse("1,5 l melk, 200 g rijst,2 ei").Select(p => (p.Name, p.Quantity!.Value)));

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
    [InlineData("1,5 l melk", "melk", 1500, "ml")]
    [InlineData("1.000 g rice", "rice", 1000, "g")]
    [InlineData("1.5 kg potatoes", "potatoes", 1500, "g")]
    [InlineData("0,5 banaan", "banaan", 0.5, null)]
    [InlineData("25 cl lait", "lait", 250, "ml")]
    [InlineData("twee sneetjes brood", "brood", 2, "slice")]
    [InlineData("een glas van melk", "melk", 1, "glass")]
    [InlineData("2 el d'huile", "huile", 2, "tbsp")]
    public void Amounts_and_units_are_read(string text, string name, double quantity, string? unit)
    {
        var part = Assert.Single(new RuleBasedMealTextParser().Parse(text));

        Assert.Equal((name, (decimal)quantity, unit), (part.Name, part.Quantity!.Value, part.Unit));
    }
}
