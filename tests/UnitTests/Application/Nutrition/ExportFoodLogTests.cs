using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>The food log in the data export (#126).</summary>
public sealed class ExportFoodLogTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 6);

    private async Task<User> SeedUser(PreferenceChanges? changes = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (changes is not null) user.UpdatePreferences(changes);
        await UserRepository.Save(user);
        return user;
    }

    private async Task Eat(User user, DateOnly date, decimal kcal)
    {
        var day = FoodDay.Create(user.Id, date);
        day.QuickAdd(null, "Food", Nutrients.Create(kcal, 10, 20, 5));
        await FoodDayRepository.Save(day);
    }

    private Task<ExportFoodLogOutput> Export(User user, DateOnly from) =>
        new ExportFoodLog(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery())
            .Execute(new ExportFoodLogInput(from, Today));

    [Fact]
    public async Task Each_day_shows_the_targets_that_applied_then()
    {
        var user = await SeedUser();
        var targets = NutritionTargets.Create(user.Id, Today.AddDays(-2), 2000, 150, 200, 60);
        targets.Set(Today, 2500, 160, 300, 70);
        await NutritionTargetsRepository.Save(targets);
        await Eat(user, Today.AddDays(-2), 1800);
        await Eat(user, Today, 2400);
        await Eat(user, Today.AddDays(-40), 999); // outside the range

        var output = await Export(user, Today.AddDays(-29));

        // Estimates run on from the older day, so the range has more days than the ones with food.
        Assert.All(output.Days, d => Assert.True(d.Date >= Today.AddDays(-29)));
        Assert.Equal(2, output.Days.Sum(d => d.Entries.Count));
        var byDate = output.Days.ToDictionary(d => d.Date);
        Assert.Equal(2000, byDate[Today.AddDays(-1)].Targets!.Kcal);
        Assert.Equal(2500, byDate[Today].Targets!.Kcal);
        Assert.NotNull(byDate[Today].ExpenditureKcal);
    }

    [Fact]
    public async Task The_estimate_is_left_out_when_it_is_off()
    {
        var user = await SeedUser(new PreferenceChanges { ExpenditureEstimate = false });
        await Eat(user, Today, 2000);

        var output = await Export(user, Today.AddDays(-29));

        Assert.False(output.Expenditure);
        Assert.Null(Assert.Single(output.Days).ExpenditureKcal);
    }

    [Fact]
    public async Task No_food_means_no_days()
    {
        var user = await SeedUser();
        Assert.Empty((await Export(user, Today.AddDays(-29))).Days);
    }

    [Fact]
    public async Task Refused_while_nutrition_is_off()
    {
        var user = await SeedUser(new PreferenceChanges { NutritionModule = false });
        await Assert.ThrowsAsync<NutritionModuleOffException>(() => Export(user, Today));
    }
}
