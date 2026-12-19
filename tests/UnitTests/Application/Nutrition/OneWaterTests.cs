using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>One "Water" for every plain water, and what is logged as water adds to the day's water (#279).</summary>
public sealed class OneWaterTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2026, 6, 1);

    private static FoodCandidate Generic(string id, string name, decimal kcal = 0) =>
        new(id, name, null, new FoodCandidateNutrients(kcal, 0, 0, 0, null), null, FoodSource.Generic, "USDA");

    private readonly StubFoodDatabase _database = new(
        Generic("usda:1", "Water, bottled, generic"), Generic("usda:2", "Water, tap, drinking"),
        Generic("usda:3", "Mineral water, sparkling"), Generic("usda:4", "Water chestnuts, raw", 36),
        Generic("usda:5", "Flavored water, with sugar", 20), Generic("usda:6", "Watermelon, raw", 30));

    private async Task<User> UserWith(bool tracking = true)
    {
        var user = User.Create("a@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.UpdatePreferences(new PreferenceChanges { WaterTracking = tracking });
        await UserRepository.Save(user);
        return user;
    }

    private SearchFoods Search(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id), _database, CreateLogger<SearchFoods>());
    private LogWater Log(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<LogWater>());
    private GetWaterDay Read(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id));

    [Theory]
    [InlineData("Water, bottled, generic")]
    [InlineData("Water, tap, drinking")]
    [InlineData("Mineral water, sparkling")]
    [InlineData("Spuitwater")]
    [InlineData("Plat water")]
    [InlineData("Eau minérale gazeuse")]
    [InlineData("Eau du robinet")]
    [InlineData("Wasser")]
    [InlineData("Mineralwasser, still")]
    public void Plain_water_in_any_language_is_water(string text) => Assert.True(DrinkingWater.IsVariant(text));

    [Theory]
    [InlineData("Water chestnuts, raw")]
    [InlineData("Watermelon, raw")]
    [InlineData("Flavored water, with sugar")]
    [InlineData("Water with lemon")]
    [InlineData("Coconut water")]
    [InlineData("Gewoon")]
    [InlineData("")]
    public void Flavoured_or_other_foods_are_not_water(string text) => Assert.False(DrinkingWater.IsVariant(text));

    [Theory]
    [InlineData("water")]
    [InlineData("spuitwater")]
    [InlineData("plat water")]
    [InlineData("eau")]
    [InlineData("Wasser")]
    public async Task Searching_for_water_gives_one_water_and_none_of_the_variants(string query)
    {
        var user = await UserWith();

        var result = await Search(user).Execute(new SearchFoodsInput(query));

        var water = Assert.Single(result.Products, p => p.ExternalId == Food.DrinkingWaterId);
        Assert.Equal(water, result.Products[0]);
        Assert.Equal("Generic", water.Source);
        Assert.Equal(100, water.Per100G.Other![NutrientCatalog.Water]);
        Assert.Equal(["1 glass", "1 bottle", "1 sip"], water.Servings.Select(s => s.Name));
        Assert.DoesNotContain(result.Products, p => p.Name is "Water, bottled, generic" or "Water, tap, drinking" or "Mineral water, sparkling");
    }

    [Fact]
    public async Task Water_that_is_not_plain_stays_in_the_results()
    {
        var user = await UserWith();

        var result = await Search(user).Execute(new SearchFoodsInput("water"));

        Assert.Contains(result.Products, p => p.Name == "Flavored water, with sugar");
        Assert.Contains(result.Products, p => p.Name == "Water chestnuts, raw");
    }

    [Fact]
    public async Task With_water_tracking_off_water_is_a_food_like_any_other()
    {
        var user = await UserWith(tracking: false);

        var result = await Search(user).Execute(new SearchFoodsInput("water"));

        Assert.DoesNotContain(result.Products, p => p.ExternalId == Food.DrinkingWaterId);
        Assert.Contains(result.Products, p => p.Name == "Water, bottled, generic");
        Assert.Contains(result.Products, p => p.Name == "Water, tap, drinking");
    }

    [Fact]
    public async Task Water_picked_from_the_search_is_one_food_and_adds_to_the_days_water()
    {
        var user = await UserWith();
        var water = (await Search(user).Execute(new SearchFoodsInput("water"))).Products[0];
        var save = new SaveDatabaseFood(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<SaveDatabaseFood>());
        var saved = await save.Execute(new SaveDatabaseFoodInput(water.ExternalId, water.Name, null,
            new NutrientsData(0, 0, 0, 0, null, new Dictionary<string, decimal> { [NutrientCatalog.Water] = 100 }), water.Servings, water.Source));
        var logFood = new LogFoodEntry(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<LogFoodEntry>());

        await logFood.Execute(new LogFoodEntryInput(Day, FoodId: saved.Food.Id, Grams: 250));
        await logFood.Execute(new LogFoodEntryInput(Day, FoodId: saved.Food.Id, Grams: 500));

        Assert.Equal(750, (await Read(user).Execute(new GetWaterDayInput(Day))).Water!.Ml);
        // Once saved, the user's own Water comes back instead of a second one.
        var again = await Search(user).Execute(new SearchFoodsInput("water"));
        Assert.Equal(Food.DrinkingWaterId, Assert.Single(again.Foods).ExternalId);
        Assert.DoesNotContain(again.Products, p => p.ExternalId == Food.DrinkingWaterId);
    }

    [Fact]
    public async Task Other_foods_water_content_and_a_deleted_water_entry_are_left_out_of_the_total()
    {
        var user = await UserWith();
        var current = StubCurrentUser.With(user.Id);
        await new CreateFood(UnitOfWork, current, CreateLogger<CreateFood>()).Execute(
            new CreateFoodInput("Soup", null, new NutrientsData(40, 2, 5, 1, null, new Dictionary<string, decimal> { [NutrientCatalog.Water] = 90 })));
        var soup = (await new ListFoods(UnitOfWork, current).Execute(new ListFoodsInput())).Foods.Single();
        var logFood = new LogFoodEntry(UnitOfWork, current, CreateLogger<LogFoodEntry>());
        await logFood.Execute(new LogFoodEntryInput(Day, FoodId: soup.Id, Grams: 400));
        var drink = await Log(user).Execute(new LogWaterInput(Day, 300));

        Assert.Equal(300, (await Read(user).Execute(new GetWaterDayInput(Day))).Water!.Ml);

        await new DeleteFoodEntry(UnitOfWork, current, CreateLogger<DeleteFoodEntry>()).Execute(new DeleteFoodEntryInput(Day, drink.Entry.Id));
        Assert.Equal(0, (await Read(user).Execute(new GetWaterDayInput(Day))).Water!.Ml);
    }

    [Fact]
    public async Task Log_water_adds_to_the_day_and_a_repeated_client_id_counts_once()
    {
        var user = await UserWith();
        var clientId = Guid.NewGuid();

        await Log(user).Execute(new LogWaterInput(Day, 250, clientId));
        await Log(user).Execute(new LogWaterInput(Day, 250, clientId));
        var after = await Log(user).Execute(new LogWaterInput(Day, 500));

        Assert.Equal(750, after.Water.Ml);
        Assert.Equal(2000, after.Water.GoalMl);
        Assert.Equal(0, after.Entry.Nutrients.Kcal);
    }

    [Fact]
    public async Task A_total_set_before_water_was_a_food_still_counts()
    {
        var user = await UserWith();
        var old = WaterDay.Create(user.Id, Day);
        old.SetTotal(1000);
        await WaterDayRepository.Save(old);

        await Log(user).Execute(new LogWaterInput(Day, 250));

        Assert.Equal(1250, (await Read(user).Execute(new GetWaterDayInput(Day))).Water!.Ml);
    }

    [Fact]
    public async Task Log_water_is_refused_with_water_tracking_off()
    {
        var user = await UserWith(tracking: false);

        await Assert.ThrowsAsync<InvalidNutritionException>(() => Log(user).Execute(new LogWaterInput(Day, 250)));
    }
}
