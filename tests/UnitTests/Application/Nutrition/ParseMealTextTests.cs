using Bloom.Application.Contracts.Ports;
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
    private StubFoodDatabase _database = new();

    private async Task<Food> Food(string name, params ServingSize[] servings)
    {
        var food = Bloom.Domain.Nutrition.Food.Create(_user.Id, name, null, Nutrients.Create(100, 10, 10, 2), servings);
        await FoodRepository.Save(food);
        return food;
    }

    private async Task<IReadOnlyList<ParsedPartData>> Parse(string text, bool on = true, string? language = null)
    {
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = on });
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            _generic, _database, NullLogger<ParseMealText>.Instance);
        return (await useCase.Execute(new ParseMealTextInput(text, Today, null, language))).Parts;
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

    [Fact]
    public void A_food_with_another_is_read_as_one_dish_as_well_as_two()
    {
        var parts = new RuleBasedMealTextParser().Parse("koffie met melk");

        Assert.Equal([("koffie", "koffie melk", "koffie met melk"), ("melk", null, null)], parts.Select(p => (p.Name, p.With, p.WithText)));
    }

    [Fact]
    public void Foods_listed_with_and_are_separate_dishes()
    {
        Assert.All(new RuleBasedMealTextParser().Parse("koffie en melk"), p => Assert.Null(p.With));
    }

    [Theory]
    [InlineData("1 mini paprika", "paprika", "small")]
    [InlineData("2 petites tomates", "tomates", "small")]
    [InlineData("een grote appel", "appel", "large")]
    [InlineData("1 appel", "appel", null)]
    public void A_size_word_moves_out_of_the_name(string text, string name, string? size)
    {
        var part = Assert.Single(new RuleBasedMealTextParser().Parse(text));

        Assert.Equal((name, size), (part.Name, part.Size));
    }

    [Theory]
    [InlineData("2 plakken ham", "ham", 2, "slice")]
    [InlineData("zes plakjes kaas", "kaas", 6, "slice")]
    [InlineData("een handvol noten", "noten", 1, "handful")]
    [InlineData("anderhalve appel", "appel", 1.5, null)]
    [InlineData("six tranches de jambon", "jambon", 6, "slice")]
    [InlineData("zwei Scheiben Käse", "scheiben käse", 2, null)]
    [InlineData("een blikje tonijn", "tonijn", 1, "can")]
    public void Dutch_French_and_German_amounts_are_read(string text, string name, double quantity, string? unit)
    {
        var part = Assert.Single(new RuleBasedMealTextParser().Parse(text));

        Assert.Equal((name, (decimal)quantity, unit), (part.Name, part.Quantity, part.Unit));
    }

    [Fact]
    public async Task The_other_foods_of_yours_that_fit_are_offered_to_swap_to()
    {
        await Food("Rice");
        await Food("Brown rice");
        await Food("Rice cakes with chocolate and nuts");

        var part = Assert.Single(await Parse("rice"));

        Assert.Equal("Rice", part.Match);
        Assert.Equal(["Brown rice"], part.Others.Select(f => f.Name));
    }

    [Fact]
    public async Task A_handful_with_no_portion_of_its_own_is_thirty_grams()
    {
        var part = Assert.Single(await Parse("a handful rice"));

        Assert.Equal(30m, part.Generic[0].Grams);
    }

    [Fact]
    public async Task Coffee_with_milk_becomes_one_item_when_a_generic_food_has_both()
    {
        _database = new StubFoodDatabase();
        var generic = new StubGenericFoods("koffie melk, gezet");
        var me = StubCurrentUser.With(_user.Id);
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = true });
        await UserRepository.Save(_user);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            generic, _database, NullLogger<ParseMealText>.Instance);

        var part = Assert.Single((await useCase.Execute(new ParseMealTextInput("koffie met melk", Today))).Parts);

        Assert.Equal(("koffie met melk", "koffie melk, gezet"), (part.Text, part.Match));
    }

    [Fact]
    public async Task Coffee_with_milk_stays_two_foods_when_no_generic_food_has_both()
    {
        var parts = await Parse("rice with broccoli");

        Assert.Equal(["Rice, white, cooked", "Broccoli, raw"], parts.Select(p => p.Match));
    }

    [Fact]
    public async Task What_no_generic_food_has_is_guessed_from_open_food_facts_and_marked_by_its_source()
    {
        _database = new StubFoodDatabase(new FoodCandidate("5400000000001", "Wortelwrap", "Delhaize", new FoodCandidateNutrients(250, 8, 40, 5, 2), null));

        var part = Assert.Single(await Parse("wortelwrap"));

        Assert.Equal(("Wortelwrap", "OpenFoodFacts"), (part.Match, part.Generic[0].Food.Source));
    }

    [Theory]
    [InlineData("mini paprika")]
    [InlineData("2 mini paprika")]
    [InlineData("paprika")]
    public async Task A_recent_snack_that_only_has_the_word_in_its_name_does_not_beat_the_food_you_mean(string text)
    {
        var chips = await Food("Lay's Oven Baked Grilled Paprika");
        await Food("Mini Paprika");
        var day = FoodDay.Create(_user.Id, Today.AddDays(-1));
        day.LogFood(null, chips, 30);
        await FoodDayRepository.Save(day);

        var part = Assert.Single(await Parse(text));

        Assert.Equal("Mini Paprika", part.Match);
    }

    [Fact]
    public async Task Your_food_saved_in_another_language_is_found_before_a_generic_one()
    {
        await Food("Kipfilet");
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = true });
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            _generic, _database, NullLogger<ParseMealText>.Instance, new Bloom.Infrastructure.GenericFoods.FoodWords());

        var part = Assert.Single((await useCase.Execute(new ParseMealTextInput("chicken breast", Today, null, "en"))).Parts);

        Assert.Equal("Kipfilet", part.Match);
    }

    [Fact]
    public async Task A_branded_snack_that_only_has_the_word_in_its_name_is_not_a_guess()
    {
        _database = new StubFoodDatabase(new FoodCandidate("5400000000002", "Lay's Oven Baked Grilled Paprika", "Lay's", new FoodCandidateNutrients(450, 6, 70, 15, 4), null));

        var part = Assert.Single(await Parse("paprika"));

        Assert.Null(part.Match);
    }

    [Fact]
    public async Task The_language_of_the_app_goes_to_the_generic_foods()
    {
        await Parse("rice", language: "nl");

        Assert.Equal("nl", _generic.LastLanguage);
    }

    [Fact]
    public async Task A_count_of_a_whole_food_becomes_grams_through_its_piece()
    {
        var radish = new FoodCandidate("usda:1", "Radishes, raw", null, new FoodCandidateNutrients(16, 0.7m, 3.4m, 0.1m, 1.6m), null,
            FoodSource.Generic, "USDA", [new FoodCandidatePortion("1 cup slices", 116), new FoodCandidatePortion("≈ 1 radish", 8)]);
        var me = StubCurrentUser.With(_user.Id);
        _user.UpdatePreferences(new PreferenceChanges { DescribeMeal = true });
        await UserRepository.Save(_user);
        var useCase = new ParseMealText(UnitOfWork, me, new RuleBasedMealTextParser(),
            new ListSavedMeals(UnitOfWork, me), new GetRecentFoods(UnitOfWork, me), new ListFoods(UnitOfWork, me),
            new FixedGeneric(radish), _database, NullLogger<ParseMealText>.Instance);

        var part = Assert.Single((await useCase.Execute(new ParseMealTextInput("4 radishes", Today))).Parts);

        Assert.Equal((32m, "≈ 1 radish", 4m), (part.Generic[0].Grams, part.Generic[0].ServingName, part.Generic[0].ServingCount));
    }

    [Fact]
    public async Task A_spoon_of_something_with_no_spoon_portion_is_a_spoon()
    {
        var part = Assert.Single(await Parse("2 tbsp rice"));

        Assert.Equal((30m, (string?)null), (part.Generic[0].Grams, part.Generic[0].ServingName));
    }

    private sealed class FixedGeneric(params FoodCandidate[] foods) : Bloom.Application.Contracts.Ports.IGenericFoods
    {
        public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            new(await ForMeal(query, limit, language, ct));

        public Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<FoodCandidate>>(foods);
    }
}
