using Bloom.Application.Contracts;
using Bloom.Application.Health;
using Bloom.Application.Insights;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Insights;

/// <summary>From logged nights to insights about them (#322); the statistics themselves are in <see cref="InsightEngineTests"/>.</summary>
public sealed class GetNightInsightsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private const int Nights = 160;
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly Random _random = new(3);

    private static DateOnly Morning(int i) => new DateOnly(2026, 12, 6).AddDays(-i);

    /// <summary>Alcohol on some evenings, and an HRV 8% lower the night after 20 g; each evening logged with a time.</summary>
    private async Task Drinking(FoodDayStatus status = FoodDayStatus.Complete, bool timed = true)
    {
        for (var i = 0; i < Nights; i++)
        {
            var (morning, drinks) = (Morning(i), (i * 7 + i / 3) % 5 < 2);
            var ms = 60 * (drinks ? 0.92 : 1) * Math.Exp((_random.NextDouble() - 0.5) * 0.12);
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, morning, HealthDataSource.Oura, $"h{i}", 55, (decimal)ms));
            var woke = morning.ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"n{i}", woke.AddHours(-8), woke, 0, 400 + _random.Next(0, 60)));
            await DailyActivityRepository.Save(DailyActivity.Create(_user.Id, morning.AddDays(-1), HealthDataSource.Oura, $"a{i}", 6000 + _random.Next(0, 6000)));

            var day = FoodDay.Create(_user.Id, morning.AddDays(-1));
            day.QuickAdd(null, "Dinner", Nutrients.Create(2200, 120, 250, 70, null, new Dictionary<string, decimal> { ["alcohol"] = drinks ? 20 : 0 }),
                timed ? morning.AddDays(-1).ToDateTime(new TimeOnly(18 + i % 4, 30), DateTimeKind.Utc) : null);
            day.SetStatus(status);
            await FoodDayRepository.Save(day);
        }
    }

    private async Task<AssociationsData?> Get()
    {
        await UserRepository.Save(_user);
        var currentUser = StubCurrentUser.With(_user.Id);
        return (await new GetAssociations(UnitOfWork, currentUser, new FakeTrainingSetsQuery(),
            new GetTrainingLoad(UnitOfWork, currentUser, new FakeTrainingSessionsQuery(), new TrainingLoadOptions()), new ReadinessOptions())
            .Execute(new GetAssociationsInput(Today))).Associations;
    }

    [Fact]
    public async Task Nights_after_alcohol_go_with_a_lower_HRV()
    {
        await Drinking();

        var data = (await Get())!;

        var i = Assert.Single(data.Insights, x => x.Outcome == "NightHrv" && x.Predictor == "AlcoholDayBefore");
        Assert.Equal(("Percent", "Grams", 10d, InsightTopic.Nutrition, "insights-night-hrv"), (i.Unit, i.StepUnit, i.Step, i.Topic, i.Method));
        Assert.False(i.Better);
        Assert.InRange(i.Effect, -6, -2);
        Assert.InRange(i.Low, -8, i.Effect);
        Assert.Equal(Nights, i.Days);
        // Nights are not training days: nothing here counts towards the days the Training page asks for.
        Assert.Equal(0, data.Days);
    }

    [Fact]
    public async Task Food_days_that_are_not_complete_do_not_count()
    {
        await Drinking(FoodDayStatus.Incomplete);

        var data = (await Get())!;

        Assert.DoesNotContain(data.Insights, x => x.Predictor == "AlcoholDayBefore");
        Assert.DoesNotContain(data.Detectable, x => x.Predictor == "AlcoholDayBefore");
    }

    [Fact]
    public async Task A_muted_nutrition_topic_or_the_module_off_tests_nothing_about_food_and_the_outcomes_still_work()
    {
        await Drinking();
        _user.UpdatePreferences(new PreferenceChanges { NutritionModule = false });

        var data = (await Get())!;

        Assert.DoesNotContain(data.Insights, x => x.Topic == InsightTopic.Nutrition);
        Assert.DoesNotContain(data.Detectable, x => x.Topic == InsightTopic.Nutrition);
        // Steps are still asked of the nights.
        Assert.Contains(data.Detectable, x => x.Outcome == "NightHrv" && x.Predictor == "StepsDayBefore");
    }

    [Fact]
    public async Task Movement_outside_training_is_asked_of_the_nights_until_the_topic_is_muted()
    {
        await Drinking();
        for (var i = 0; i < Nights; i++)
            await DailyActivityRepository.Save(DailyActivity.Create(_user.Id, Morning(i).AddDays(-1), HealthDataSource.GoogleHealth, $"m{i}", activeMinutes: _random.Next(0, 90)));

        Assert.Contains(AllPairs(await Get()).Concat((await Get())!.Detectable), x => x is { Outcome: "NightHrv", Predictor: "MovementDayBefore", Topic: InsightTopic.Movement });

        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Movement] });
        var muted = (await Get())!;
        Assert.DoesNotContain(AllPairs(muted).Concat(muted.Detectable), x => x.Predictor is "MovementDayBefore" or "StepsDayBefore");
    }

    [Fact]
    public async Task Without_the_health_data_module_the_nights_are_not_an_outcome()
    {
        await Drinking();
        _user.UpdatePreferences(new PreferenceChanges { HealthDataModule = false });

        var data = (await Get())!;

        Assert.DoesNotContain(data.Insights, x => x.Outcome.StartsWith("Night", StringComparison.Ordinal));
        Assert.Equal(0, data.Tested);
    }

    [Fact]
    public async Task A_muted_hrv_topic_leaves_out_the_HRV_and_resting_heart_rate_nights_but_not_the_sleep()
    {
        await Drinking();
        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Hrv] });

        var data = (await Get())!;

        Assert.DoesNotContain(data.Insights, x => x.Outcome is "NightHrv" or "NightRestingHr");
        Assert.Contains(data.Detectable, x => x.Outcome == "NightSleep");
    }

    [Fact]
    public async Task The_hours_since_the_last_meal_need_the_time_of_every_entry()
    {
        await Drinking();
        Assert.Contains((await Get())!.Detectable.Concat(AllPairs(await Get())), x => x.Predictor == "HoursSinceLastMeal");
    }

    [Fact]
    public async Task Entries_without_a_time_leave_out_the_timing_predictors_and_not_the_alcohol()
    {
        await Drinking(timed: false);

        var data = (await Get())!;

        Assert.DoesNotContain(data.Detectable, x => x.Predictor is "HoursSinceLastMeal" or "CaffeineAfternoon");
        Assert.Contains(data.Insights, x => x.Predictor == "AlcoholDayBefore");
    }

    private static IEnumerable<DetectableInsight> AllPairs(AssociationsData? data) =>
        data!.Insights.Select(i => new DetectableInsight(i.Outcome, i.Predictor, 0, i.Unit, i.Step, i.StepUnit, i.Topic));

    [Fact]
    public async Task A_night_insight_can_be_given_feedback()
    {
        Assert.True(GetAssociations.IsInsight("NightHrv", "AlcoholDayBefore"));
        Assert.True(GetAssociations.IsInsight("NightSleep", "SessionBeforeBed"));
        Assert.False(GetAssociations.IsInsight("NightHrv", "Nonsense"));
        await Task.CompletedTask;
    }
}
