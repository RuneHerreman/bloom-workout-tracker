using System.Text.Json;
using Bloom.Application.Contracts;
using Bloom.Application.Health;
using Bloom.Application.Insights;
using Bloom.Application.Nutrition;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Injuries.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Insights;

/// <summary>From logged data to insights (#90); the statistics themselves are in <see cref="InsightEngineTests"/>.</summary>
public sealed class GetAssociationsTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    /// <summary>The last training day before this week: later ones don't count until Monday.</summary>
    private static readonly DateOnly LastDay = new(2026, 12, 4);
    private static readonly Guid Squat = Guid.NewGuid();
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeTrainingSetsQuery _sets = new();
    private readonly FakeTrainingSessionsQuery _sessions = new();
    private readonly Dictionary<DateOnly, bool> _hrvAbove = [];

    /// <summary>Training days, every third day up to last week.</summary>
    private static IEnumerable<DateOnly> Days(int count) => Enumerable.Range(0, count).Select(i => LastDay.AddDays(-3 * (count - 1 - i)));

    private static double Wobble(int i) => (i * 7 % 5 - 2) * 0.004;

    /// <summary>HRV that goes up and down every ten days, and whether that makes each day's week above normal.</summary>
    private async Task Hrv(int days)
    {
        List<Reading> readings = [];
        for (var ago = days + 70; ago >= 0; ago--)
        {
            var (date, ms) = (Today.AddDays(-ago), ago / 10 % 2 == 0 ? 70m : 55m);
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, date, HealthDataSource.Oura, $"h{ago}", null, ms));
            readings.Add(new Reading(date, Math.Log((double)ms)));
        }
        foreach (var r in readings)
            _hrvAbove[r.Date] = ReadinessMath.Assess(readings.Where(x => x.Date <= r.Date), r.Date, new ReadinessOptions()).State == SignalState.Above;
    }

    private void Lift(DateOnly date, double kg, int reps = 1, int? rir = 0, TimeOnly? at = null) =>
        _sets.Sets.Add(new TrainingSetData(Guid.NewGuid(), date.ToDateTime(at ?? new TimeOnly(18, 0), DateTimeKind.Utc), Squat, ExerciseType.Strength, null,
            reps, rir, new WeightData { Value = (decimal)kg }, null, null));

    /// <summary>Stronger by the day, plus 4% whenever HRV is above normal.</summary>
    private async Task StrongerWithHrv(int sessions = 60)
    {
        await Hrv(sessions * 3);
        foreach (var (date, i) in Days(sessions).Select((d, i) => (d, i)))
            Lift(date, 100 * (1 + i * 0.002) * (_hrvAbove[date] ? 1.04 : 1) * (1 + Wobble(i)));
    }

    private async Task<AssociationsData?> Get(DateOnly? today = null)
    {
        await UserRepository.Save(_user);
        var currentUser = StubCurrentUser.With(_user.Id);
        return (await new GetAssociations(UnitOfWork, currentUser, _sets, new GetTrainingLoad(UnitOfWork, currentUser, _sessions, new TrainingLoadOptions()), new ReadinessOptions())
            .Execute(new GetAssociationsInput(today ?? Today))).Associations;
    }

    [Fact]
    public async Task Stronger_the_higher_hrv_is_against_normal_is_found()
    {
        await StrongerWithHrv();

        var r = (await Get())!;

        Assert.Equal("Found", r.State);
        var i = Assert.Single(r.Insights);
        Assert.Equal(("Strength", "HrvVsNormal", "Percent", true), (i.Outcome, i.Predictor, i.Unit, i.Better));
        Assert.InRange(i.Effect, 1, 3);
        Assert.Equal("Percent", i.StepUnit);
        Assert.InRange(i.Step!.Value, 5, 15);
        Assert.Equal((60, Days(60).First(), LastDay), (i.Days, i.From, i.To));
        Assert.Null(i.GroupDays);
        Assert.Empty(r.RunningNeeds);
    }

    [Fact]
    public async Task An_insight_that_passed_eight_weeks_in_a_row_is_steady_and_a_newer_one_an_early_sign()
    {
        await StrongerWithHrv();
        var steady = Assert.Single((await Get())!.Insights);

        Assert.Equal((InsightEngine.SteadyWeeks, true), (steady.Weeks, steady.Steady));

        // The same days, but the last weeks' only: it can't have passed eight weeks ago.
        _sets.Sets.RemoveAll(s => s.Day < LastDay.AddDays(-7 * 12));
        var early = (await Get())!.Insights;
        Assert.NotEmpty(early);
        Assert.All(early, i => Assert.True(i is { Steady: false, Weeks: >= InsightEngine.EarlyWeeks and < InsightEngine.SteadyWeeks }, $"{i.Weeks} weeks"));
    }

    [Fact]
    public async Task Sick_days_are_nothing_to_learn_from()
    {
        await StrongerWithHrv();

        // Five weak sessions while sick.
        var sick = Days(60).Skip(30).Take(5).ToList();
        foreach (var date in sick)
        {
            _sets.Sets.RemoveAll(s => s.Day == date);
            Lift(date, 92);
        }
        await SickPeriodRepository.Save(SickPeriod.Create(_user.Id, sick[0], sick[^1]));
        var i = Assert.Single((await Get())!.Insights);
        Assert.Equal(("HrvVsNormal", 55), (i.Predictor, i.Days));
        Assert.InRange(i.Effect, 1, 3);

        // Switched off, or without any, those sessions count like the others.
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        var off = JsonSerializer.Serialize(await Get());
        await SickPeriodRepository.Remove((await SickPeriodRepository.ForUser(_user.Id))[0]);
        Assert.Equal(JsonSerializer.Serialize(await Get()), off);
        Assert.Contains("\"Days\":60", off);
    }

    [Fact]
    public async Task A_lift_held_back_by_an_injury_is_nothing_to_learn_from()
    {
        await StrongerWithHrv();
        var days = Days(60).Skip(30).Take(5).ToList();
        foreach (var date in days)
        {
            _sets.Sets.RemoveAll(s => s.Day == date);
            Lift(date, 92);
        }
        Injury Hurt(Guid exercise) => Injury.Create(_user.Id, InjuryArea.Knee, null, days[0], days[^1], [InjuryExercise.Create(exercise, avoid: true)]);

        // Another exercise's injury changes nothing.
        var without = JsonSerializer.Serialize(await Get());
        await InjuryRepository.Save(Hurt(Guid.NewGuid()));
        Assert.Equal(without, JsonSerializer.Serialize(await Get()));

        await InjuryRepository.Save(Hurt(Squat));
        Assert.Equal(("HrvVsNormal", 55), Assert.Single((await Get())!.Insights) is var i ? (i.Predictor, i.Days) : default);

        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        Assert.Equal(without, JsonSerializer.Serialize(await Get()));
    }

    /// <summary>Weaker the day after more movement; <paramref name="ran"/> minutes of it logged as a training run.</summary>
    private async Task WeakerAfterMoving(int ran = 0)
    {
        var random = new Random(5);
        foreach (var (date, i) in Days(80).Select((d, i) => (d, i)))
        {
            var moved = random.Next(0, 121);
            await DailyActivityRepository.Save(DailyActivity.Create(_user.Id, date.AddDays(-1), HealthDataSource.GoogleHealth, $"m{i}", steps: 8000, activeMinutes: moved + ran));
            Lift(date, 100 * (1 - 0.0005 * moved) * (1 + Wobble(i)));
            if (ran > 0)
                _sets.Sets.Add(new TrainingSetData(Guid.NewGuid(), date.AddDays(-1).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc), Guid.NewGuid(), ExerciseType.Cardio, null,
                    null, null, null, null, TimeSpan.FromMinutes(ran)));
        }
    }

    [Theory]
    [InlineData(0)]
    [InlineData(45)]
    public async Task Movement_outside_training_the_day_before_is_asked_of_strength(int ran)
    {
        await WeakerAfterMoving(ran);

        var i = Assert.Single((await Get())!.Insights, x => x.Predictor == "MovementDayBefore");

        Assert.Equal(("Strength", InsightTopic.Movement, 30d, "Minutes", false), (i.Outcome, i.Topic, i.Step, i.StepUnit, i.Better));
        Assert.InRange(i.Effect, -2.2, -0.9);
    }

    [Fact]
    public async Task Movement_is_not_asked_about_when_muted_or_with_health_data_off()
    {
        await WeakerAfterMoving();

        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Movement] });
        Assert.Equal(0, (await Get())!.Insights.Count(x => x.Topic == InsightTopic.Movement));

        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [], HealthDataModule = false });
        Assert.Equal(0, (await Get())!.Insights.Count(x => x.Topic == InsightTopic.Movement));
    }

    [Fact]
    public async Task Days_without_a_readiness_state_are_left_out()
    {
        await StrongerWithHrv();
        // Sessions from before there was any HRV: no baseline, so no state.
        foreach (var (date, n) in Days(140).Take(30).Select((d, n) => (d, n))) Lift(date, 100 * (1 + Wobble(n)));

        var i = Assert.Single((await Get())!.Insights);

        Assert.Equal((60, Days(60).First()), (i.Days, i.From));
    }

    [Fact]
    public async Task Resting_heart_rate_is_per_bpm()
    {
        // Ten days low, ten days high, and weaker the higher it is.
        for (var ago = 250; ago >= 0; ago--)
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today.AddDays(-ago), HealthDataSource.Oura, $"r{ago}", ago / 10 % 2 == 0 ? 50 : 60, null));
        foreach (var (date, n) in Days(60).Select((d, n) => (d, n)))
            Lift(date, 100 * ((Today.DayNumber - date.DayNumber) / 10 % 2 == 0 ? 1.04 : 1) * (1 + Wobble(n)));

        var i = Assert.Single((await Get())!.Insights);

        Assert.Equal(("RestingHrVsNormal", "Bpm", false, InsightTopic.Hrv), (i.Predictor, i.StepUnit, i.Effect > 0, i.Topic));
    }

    [Fact]
    public async Task Insights_stay_the_same_all_week()
    {
        await StrongerWithHrv();
        var thursday = await Get();
        // Logged this week: counts from next Monday on.
        Lift(Today.AddDays(-3), 40);
        Lift(Today, 250);

        Assert.Equivalent(thursday, await Get(Today.AddDays(-3)), strict: true);
        Assert.Equivalent(thursday, await Get(Today.AddDays(3)), strict: true);
    }

    [Fact]
    public async Task An_insight_serialises_with_its_effect_interval_n_period_and_method()
    {
        await StrongerWithHrv();

        var json = JsonSerializer.SerializeToElement(await Get(), JsonSerializerOptions.Web).GetProperty("insights")[0];

        foreach (var name in (string[])["effect", "low", "high", "days"])
            Assert.Equal(JsonValueKind.Number, json.GetProperty(name).ValueKind);
        Assert.Equal("2026-12-04", json.GetProperty("to").GetString());
        Assert.Equal(JsonValueKind.String, json.GetProperty("from").ValueKind);
        Assert.Equal("insights-strength", json.GetProperty("method").GetString());
    }

    [Fact]
    public async Task Getting_stronger_without_any_effect_gives_no_insight()
    {
        await Hrv(180);
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i))) Lift(date, 100 * (1 + i * 0.004) * (1 + Wobble(i)));

        var r = (await Get())!;

        Assert.Equal(("NoneFound", 60), (r.State, r.Days));
        Assert.True(r.Tested > 0);
        Assert.Empty(r.Insights);
        // Every pair tested says how big a link it could have found, in percent and above zero.
        Assert.InRange(r.Detectable.Count, 1, r.Tested);
        Assert.All(r.Detectable, d => Assert.True(d is { Unit: "Percent", Effect: > 0 }));
    }

    /// <summary>Stronger the day after more carbs; every day complete unless said otherwise.</summary>
    private async Task StrongerWithCarbs(FoodDayStatus status = FoodDayStatus.Complete)
    {
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i)))
        {
            var carbs = i * 13 % 7 < 3 ? 400 : 200;
            var day = FoodDay.Create(_user.Id, date.AddDays(-1));
            day.QuickAdd(null, "Food", Nutrients.Create(2500, 150, carbs, 70));
            day.SetStatus(status);
            await FoodDayRepository.Save(day);
            Lift(date, 100 * (carbs > 300 ? 1.04 : 1) * (1 + Wobble(i)));
        }
    }

    [Fact]
    public async Task Stronger_the_day_after_more_carbs_is_found()
    {
        await StrongerWithCarbs();

        var i = (await Get())!.Insights.Single(x => x.Outcome == "Strength" && x.Predictor == "CarbsDayBefore");

        Assert.Equal((InsightTopic.Nutrition, 50d, "Grams", true), (i.Topic, i.Step, i.StepUnit, i.Better));
    }

    [Fact]
    public async Task Incomplete_food_days_are_left_out()
    {
        await StrongerWithCarbs(FoodDayStatus.Incomplete);

        Assert.Empty((await Get())!.Insights);
    }

    [Fact]
    public async Task A_muted_nutrition_topic_tests_nothing_about_food()
    {
        await StrongerWithCarbs();
        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Nutrition] });

        Assert.DoesNotContain((await Get())!.Insights, x => x.Topic == InsightTopic.Nutrition);
    }

    [Fact]
    public async Task Protein_this_week_is_per_kg_of_the_latest_weigh_in()
    {
        await UserRepository.Save(_user);
        var day = FoodDay.Create(_user.Id, Today.AddDays(-1));
        day.QuickAdd(null, "Food", Nutrients.Create(2500, 144, 250, 70));
        await FoodDayRepository.Save(day);
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user.Id, Today, 80m, null, BodyMeasurementSource.Manual));

        var output = await new GetWeeklyProtein(UnitOfWork, StubCurrentUser.With(_user.Id)).Execute(new GetWeeklyProteinInput(Today));

        Assert.Equal(1.8m, output.GramsPerKg);
    }

    [Fact]
    public async Task Twelve_sessions_are_not_enough_data()
    {
        await StrongerWithHrv(12);
        var r = (await Get())!;
        Assert.Equal(("NotEnoughData", 12, 20, 0), (r.State, r.Days, r.NeededDays, r.Tested));
        Assert.Empty(r.Insights);
        Assert.Empty(r.Detectable);
    }

    [Fact]
    public async Task No_data_at_all_is_not_enough_data() => Assert.Equal(("NotEnoughData", 0), ((await Get())!.State, (await Get())!.Days));

    [Fact]
    public async Task Sets_of_more_than_ten_reps_and_light_days_say_nothing_about_strength()
    {
        await StrongerWithHrv();
        var before = (await Get())!.Insights;
        foreach (var date in Days(60)) Lift(date, 200, reps: 11);
        Lift(LastDay.AddDays(-1), 40);

        Assert.Equivalent(before, (await Get())!.Insights);
    }

    /// <summary>Zones with the resting and maximum heart rate that running is measured against (#313).</summary>
    private void KnowsHeartRates() => _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.HeartRateReserve, 190, 50, null));

    [Fact]
    public async Task Faster_running_at_the_same_heart_rate_is_in_seconds_per_km()
    {
        KnowsHeartRates();
        await Hrv(180);
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i)))
        {
            // 6:00 per km at 150 bpm; 4% faster at that heart rate when HRV is above normal.
            var metres = 10_000 * (_hrvAbove[date] ? 1.04 : 1) * (1 + Wobble(i));
            await ActivityRouteRepository.Save(ActivityRoute.CreateProcessed(_user.Id, EntityId.New<LoggedWorkoutId>(), "Outdoor Run",
                date.ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc), "hash", DateTime.UtcNow,
                RouteStats.Create(metres, 3600, 3600, null, null, 150, 170, null, null), "poly", RouteStreams.Create([0, 100], null, [50, 50.1], [4, 4.1], null, null, null, null, null)));
        }

        var pace = Assert.Single((await Get())!.Insights);

        Assert.Equal(("RunningPace", "HrvVsNormal", "SecondsPerKm", true, "insights-running"), (pace.Outcome, pace.Predictor, pace.Unit, pace.Better, pace.Method));
        Assert.InRange(pace.Effect, -9, -3);
        Assert.True(pace.Low < pace.Effect && pace.Effect < pace.High);

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        Assert.Empty((await Get())!.Insights);
    }

    [Fact]
    public async Task Training_load_counts_from_the_day_before()
    {
        // One hard session in three leaves fatigue behind, which costs strength in the next.
        List<TrainingSessionData> sessions = [];
        var days = Days(60).ToList();
        for (var i = 0; i < days.Count; i++)
        {
            var at = days[i].ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc);
            sessions.Add(new TrainingSessionData(Guid.NewGuid(), at, i % 3 == 0 ? 10 : 2, 20, 0, 0));
            Lift(days[i], 100 * (i % 3 == 1 ? 0.95 : 1) * (1 + Wobble(i)));
        }
        await UserRepository.Save(_user);
        var currentUser = StubCurrentUser.With(_user.Id);
        var result = (await new GetAssociations(UnitOfWork, currentUser, _sets,
            new GetTrainingLoad(UnitOfWork, currentUser, new FakeTrainingSessionsQuery([.. sessions]), new TrainingLoadOptions()), new ReadinessOptions())
            .Execute(new GetAssociationsInput(Today))).Associations!;

        var fatigue = Assert.Single(result.Insights);
        Assert.Equal(("TrainingFatigue", "Load", false), (fatigue.Predictor, fatigue.StepUnit, fatigue.Better));
        Assert.True(fatigue.Step > 1);
    }

    [Fact]
    public async Task Sleep_is_per_hour_and_a_muted_topic_is_left_out()
    {
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i)))
        {
            var hours = 6 + i * 7 % 4;
            var woke = date.ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"n{i}", woke.AddHours(-10), woke, 0, hours * 60));
            Lift(date, 100 * (1 + 0.02 * hours) * (1 + (i * 3 % 5 - 2) * 0.004));
        }

        var sleep = Assert.Single((await Get())!.Insights);
        Assert.Equal(("SleepLastNight", 1.0, "Hours"), (sleep.Predictor, sleep.Step, sleep.StepUnit));
        Assert.InRange(sleep.Effect, 1.4, 2.2);
        Assert.Null(sleep.GroupDays);

        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Sleep] });
        Assert.Empty((await Get())!.Insights);
        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [], HealthDataModule = false });
        Assert.Empty((await Get())!.Insights);
    }

    [Fact]
    public async Task Resting_heart_rate_with_a_spread_under_half_a_bpm_is_still_tested()
    {
        // 50 bpm with two days of 51 in every twenty: the weeks around them are a fraction of a bpm above normal (an SD
        // under 0.5), and weaker.
        for (var ago = 250; ago >= 0; ago--)
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today.AddDays(-ago), HealthDataSource.Oura, $"r{ago}", ago % 20 < 2 ? 51 : 50, null));
        foreach (var (date, n) in Days(60).Select((d, n) => (d, n)))
        {
            var ago = Today.DayNumber - date.DayNumber;
            var spike = Enumerable.Range(ago, 7).Any(x => x % 20 < 2);
            Lift(date, 100 * (spike ? 1 : 1.04) * (1 + Wobble(n)));
        }

        var i = Assert.Single((await Get())!.Insights);

        Assert.Equal(("RestingHrVsNormal", "Bpm"), (i.Predictor, i.StepUnit));
        Assert.InRange(i.Step!.Value, 0.1, 0.9);
    }

    [Fact]
    public async Task Sessions_a_few_minutes_apart_are_not_later_than_usual()
    {
        // Always about 18:00, 5 minutes later on the stronger days.
        foreach (var (date, n) in Days(60).Select((d, n) => (d, n)))
            Lift(date, 100 * (n % 2 == 0 ? 1.04 : 1) * (1 + Wobble(n)), at: new TimeOnly(18, n % 2 == 0 ? 5 : 0));

        Assert.Empty((await Get())!.Insights);
    }

    [Fact]
    public async Task Sessions_clearly_later_than_usual_are_found()
    {
        foreach (var (date, n) in Days(60).Select((d, n) => (d, n)))
            Lift(date, 100 * (n % 2 == 0 ? 1.04 : 1) * (1 + Wobble(n)), at: new TimeOnly(n % 2 == 0 ? 19 : 17, 0));

        var i = Assert.Single((await Get())!.Insights);

        Assert.Equal("LaterThanUsual", i.Predictor);
    }

    [Fact]
    public async Task A_nap_is_not_the_nights_sleep()
    {
        // The same seven hours every night; on the stronger days a two hour nap that afternoon.
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i)))
        {
            var woke = date.ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"n{i}", woke.AddHours(-7), woke, 0, 7 * 60));
            if (i % 2 == 0)
            {
                var nap = date.ToDateTime(new TimeOnly(15, 0), DateTimeKind.Utc);
                await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"p{i}", nap, nap.AddHours(2), 0, 120));
            }
            Lift(date, 100 * (i % 2 == 0 ? 1.04 : 1) * (1 + Wobble(i)));
        }

        Assert.Empty((await Get())!.Insights);
    }

    /// <summary>A check-in every day; <paramref name="lowDays"/> training days in a row of three come in clearly below normal, and 4% lower lifts.</summary>
    private async Task WeakerWhenCheckedInLow(int lowDays, int? rir = 0)
    {
        _user.UpdatePreferences(new PreferenceChanges { ReadinessCheckIn = PromptFrequency.Always });
        var low = Days(60).Select((d, i) => (d, i)).Where(x => x.i >= 10 && x.i % 3 == 0).Take(lowDays).Select(x => x.d).ToHashSet();
        for (var day = Days(60).First().AddDays(-1); day <= LastDay; day = day.AddDays(1))
            await WellnessCheckInRepository.Save(low.Contains(day) ? WellnessCheckIn.Create(_user.Id, day, 5, 1, 5, 5, 1) : WellnessCheckIn.Create(_user.Id, day, 2, 4, 2, 3, day.Day % 2 == 0 ? 4 : 5));
        foreach (var (date, i) in Days(60).Select((d, i) => (d, i))) Lift(date, 100 * (low.Contains(date) ? 0.96 : 1) * (1 + Wobble(i)), rir: rir);
    }

    [Fact]
    public async Task Lifts_on_days_the_check_in_was_clearly_low_are_compared_with_the_others()
    {
        await WeakerWhenCheckedInLow(16);

        var low = Assert.Single((await Get())!.Insights, i => i.Predictor == "SessionReadinessLow");
        Assert.Equal(InsightTopic.Readiness, low.Topic);
        Assert.InRange(low.Effect, -6, -2);
        Assert.InRange(low.GroupDays!.Value, 8, 20);
        Assert.Null(low.Step);
    }

    [Fact]
    public async Task With_weight_suggestions_on_only_lifts_with_reps_in_reserve_are_compared_on_low_readiness_days()
    {
        // The suggested weight is held back on a low day, so without reps in reserve a lighter set can't be told from a weaker day.
        await WeakerWhenCheckedInLow(16, rir: null);
        _user.UpdatePreferences(new PreferenceChanges { AdjustedWeightSuggestions = true });

        var r = (await Get())!;
        Assert.DoesNotContain(r.Insights, i => i.Predictor == "SessionReadinessLow");
        Assert.DoesNotContain(r.Detectable, d => d.Predictor == "SessionReadinessLow");

        // The same sets, now with reps in reserve.
        for (var i = 0; i < _sets.Sets.Count; i++) _sets.Sets[i] = _sets.Sets[i] with { Rir = 0 };
        Assert.Contains((await Get())!.Insights, i => i.Predictor == "SessionReadinessLow");
    }

    [Fact]
    public async Task Without_weight_suggestions_lifts_without_reps_in_reserve_are_compared_on_low_readiness_days()
    {
        await WeakerWhenCheckedInLow(16, rir: null);
        Assert.Contains((await Get())!.Insights, i => i.Predictor == "SessionReadinessLow");
    }

    [Fact]
    public async Task Fewer_than_eight_low_days_are_not_tested()
    {
        await WeakerWhenCheckedInLow(7);

        var r = (await Get())!;
        Assert.DoesNotContain(r.Insights, i => i.Predictor == "SessionReadinessLow");
        Assert.DoesNotContain(r.Detectable, d => d.Predictor == "SessionReadinessLow");
    }

    [Fact]
    public async Task A_muted_readiness_topic_is_not_tested()
    {
        await WeakerWhenCheckedInLow(16);
        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Readiness] });
        Assert.DoesNotContain((await Get())!.Insights, i => i.Predictor == "SessionReadinessLow");
        Assert.DoesNotContain((await Get())!.Detectable, d => d.Predictor == "SessionReadinessLow");
    }

    /// <summary>Runs every third day at the same heart rate; slower the warmer it felt.</summary>
    private async Task SlowerInTheHeat(int sessions = 60)
    {
        foreach (var (date, i) in Days(sessions).Select((d, i) => (d, i)))
        {
            var feels = 10 + i * 7 % 11 * 2.0;
            var metres = 10_000 * (1 - (feels - 20) * 0.004) * (1 + Wobble(i));
            var stats = RouteStats.Create(metres, 3000, 3000, null, null, 150, 170, null, null, date.ToDateTime(new TimeOnly(8, 0), DateTimeKind.Utc));
            var streams = RouteStreams.Create([0, metres], [0, 3000], [51, 51.01], [4, 4], null, null, null, null, null);
            var route = ActivityRoute.CreateProcessed(_user.Id, EntityId.New<LoggedWorkoutId>(), "Outdoor Run",
                date.ToDateTime(new TimeOnly(8, 0), DateTimeKind.Utc), $"h{i}", DateTime.UtcNow, stats, "abc", streams);
            route.RecordWeather(RouteWeather.Create(feels, feels, 60, 2, 0, 0), DateTime.UtcNow);
            await ActivityRouteRepository.Save(route);
        }
    }

    [Fact]
    public async Task Without_a_resting_heart_rate_there_are_no_running_insights_and_it_says_so()
    {
        await SlowerInTheHeat();

        var r = (await Get())!;
        Assert.DoesNotContain(r.Insights, i => i.Outcome == "RunningPace");
        Assert.DoesNotContain(r.Detectable, d => d.Outcome == "RunningPace");
        Assert.Equal(["RestingHr"], r.RunningNeeds);

        // What a device measured is enough.
        for (var ago = 0; ago < 30; ago++)
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today.AddDays(-ago), HealthDataSource.Oura, $"r{ago}", 50));
        r = (await Get())!;
        Assert.Empty(r.RunningNeeds);
        Assert.Contains(r.Insights, i => i.Outcome == "RunningPace");

        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        Assert.Empty((await Get())!.RunningNeeds);
    }

    [Fact]
    public async Task Slower_runs_when_it_felt_warmer_are_found_unless_weather_is_muted()
    {
        KnowsHeartRates();
        await SlowerInTheHeat();

        var i = (await Get())!.Insights.Single(x => x.Predictor == "Temperature");
        Assert.Equal(("RunningPace", InsightTopic.Weather, 5.0, "Degrees", false), (i.Outcome, i.Topic, i.Step, i.StepUnit, i.Better));

        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Weather] });
        Assert.DoesNotContain((await Get())!.Insights, x => x.Predictor == "Temperature");
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Switched_off_it_does_nothing_and_comes_back(bool science, bool insights)
    {
        await StrongerWithHrv();
        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = science, Insights = insights });
        Assert.Null(await Get());
        Assert.Equal((0, 0), (_sets.Calls, _sessions.Calls));

        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = true, Insights = true });
        Assert.NotEmpty((await Get())!.Insights);
    }
}
