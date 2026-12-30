using Bloom.Application.Contracts;
using Bloom.Application.Nutrition;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>The energy balance per day and week (#260), and its setting.</summary>
public sealed class GetEnergyBalanceTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 6); // a Sunday

    private async Task<User> SeedUser()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.SetSex(Sex.Male);
        await UserRepository.Save(user);
        return user;
    }

    private async Task Eat(User user, int days, FoodDayStatus status = FoodDayStatus.Complete)
    {
        for (var i = 0; i < days; i++)
        {
            var day = FoodDay.Create(user.Id, Today.AddDays(-i));
            day.QuickAdd(null, "Food", Nutrients.Create(2500, 100, 300, 80));
            day.SetStatus(status);
            await FoodDayRepository.Save(day);
        }
    }

    private async Task<EnergyBalanceData?> Get(User user, DateOnly? date = null, params EnergyWorkoutData[] workouts) =>
        (await new GetEnergyBalance(UnitOfWork, StubCurrentUser.With(user.Id), new FakeEnergyWorkoutsQuery(workouts), new TrainingLoadOptions())
            .Execute(new GetEnergyBalanceInput(Today, date ?? Today, 1))).Balance;

    [Fact]
    public async Task A_week_has_burn_intake_and_balance_per_day_with_today_left_out()
    {
        var user = await SeedUser();
        await Eat(user, 7);

        var week = (await Get(user))!.Weeks.Single();

        Assert.Equal(new DateOnly(2026, 11, 30), week.WeekStart);
        Assert.Equal(7, week.Days.Count);
        Assert.Equal(2_000, week.Days[0].BurnKcal); // 1750 resting + 250 digestion
        Assert.Equal(500, week.Days[0].BalanceKcal);
        Assert.True(week.Days[^1].InProgress);
        Assert.Null(week.Days[^1].BalanceKcal);
        Assert.Equal(6, week.CountedDays);
        Assert.Equal(15_000, week.IntakeKcal);
        Assert.Equal("Surplus", week.Verdict);
        Assert.Equal(0.45, week.WeeklyKg);
        Assert.False(week.Anchored);
    }

    [Fact]
    public async Task Days_without_complete_food_show_burn_only_and_under_four_give_no_verdict()
    {
        var user = await SeedUser();
        await Eat(user, 7, FoodDayStatus.Incomplete);

        var week = (await Get(user))!.Weeks.Single();

        Assert.NotNull(week.Days[0].BurnKcal);
        Assert.Null(week.Days[0].BalanceKcal);
        Assert.Equal(0, week.CountedDays);
        Assert.Null(week.Verdict);
        Assert.Null(week.BalanceKcal);
    }

    [Fact]
    public async Task A_wearables_active_calories_are_used_without_adding_the_workout_again()
    {
        var user = await SeedUser();
        await Eat(user, 7);
        var day = Today.AddDays(-2);
        await DailyActivityRepository.Save(DailyActivity.Create(user.Id, day, HealthDataSource.GoogleHealth, "a", 9_000, 400));
        var lift = new EnergyWorkoutData(Guid.NewGuid(), day.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc), 20, [], null, null);

        var days = (await Get(user, workouts: lift))!.Weeks.Single().Days;

        Assert.Equal(2_400, days.Single(d => d.Date == day).BurnKcal);
        Assert.False(days.Single(d => d.Date == day).Estimated);
    }

    [Theory]
    [InlineData("Europe/Brussels", -2)]
    [InlineData(null, -3)]
    public async Task A_workout_after_local_midnight_is_burned_on_the_persons_own_day(string? zone, int dayOffset)
    {
        var user = await SeedUser();
        user.SetTimeZone(zone);
        await Eat(user, 7);
        // 23:30 UTC three days ago is 00:30 two days ago in Brussels (winter time).
        var lift = new EnergyWorkoutData(Guid.NewGuid(), Today.AddDays(-3).ToDateTime(new TimeOnly(23, 30), DateTimeKind.Utc), 20, [], null, null);

        var days = (await Get(user, workouts: lift))!.Weeks.Single().Days;

        Assert.Equal([Today.AddDays(dayOffset)], days.Where(d => d.Estimated).Select(d => d.Date));
    }

    [Fact]
    public async Task With_reliable_data_the_days_are_shifted_to_the_adaptive_estimate()
    {
        var user = await SeedUser();
        await Eat(user, 28);
        for (var i = 0; i < 28; i++)
            await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Today.AddDays(-i), 80m + 0.5m / 7 * i, null, BodyMeasurementSource.Manual));

        var week = (await Get(user, Today.AddDays(-7)))!.Weeks.Single();

        Assert.True(week.Anchored);
        Assert.InRange(week.BurnKcal!.Value / 7, 2_850, 3_150); // eating 2500 while losing half a kilo a week
        Assert.Equal("Deficit", week.Verdict);
    }

    [Fact]
    public async Task Switched_off_there_is_nothing()
    {
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { EnergyBalance = false });
        Assert.Null(await Get(user));

        user.UpdatePreferences(new PreferenceChanges { EnergyBalance = true, NutritionModule = false });
        Assert.Null(await Get(user));
    }

    [Fact]
    public async Task Everyday_activity_is_burned_too()
    {
        var user = await SeedUser();
        await Eat(user, 7);
        var day = Today.AddDays(-2);
        var training = new EnergyWorkoutData(Guid.NewGuid(), At(8), 0, [new EnergyCardioData("Outdoor Run", 1800, 5000)], 1800, 150, 400);
        var ride = new EnergyWorkoutData(Guid.NewGuid(), At(17), 0, [new EnergyCardioData("Road Cycling", 900, 4000)], 900, 118, 90);

        var before = await Burn([training], []);
        var both = await Burn([training], [ride]);

        Assert.True(both > before, $"{before} → {both}");
        Assert.Equal(await Burn([training, ride], []), both); // as much as the same ride as a workout

        DateTime At(int hour) => day.ToDateTime(new TimeOnly(hour, 0), DateTimeKind.Utc);
        async Task<int> Burn(EnergyWorkoutData[] workouts, EnergyWorkoutData[] everyday)
        {
            var query = new FakeEnergyWorkoutsQuery(workouts);
            query.Everyday.AddRange(everyday);
            var output = await new GetEnergyBalance(UnitOfWork, StubCurrentUser.With(user.Id), query, new TrainingLoadOptions()).Execute(new GetEnergyBalanceInput(Today, Today, 1));
            return output.Balance!.Weeks.Single().Days.Single(d => d.Date == day).BurnKcal!.Value;
        }
    }
}
