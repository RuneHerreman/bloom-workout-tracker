using Bloom.Application.Contracts;
using Bloom.Application.Reviews;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Reviews;

/// <summary>The weekly review's numbers (#81), for any period.</summary>
public sealed class GetPeriodSummaryTests : ApplicationTestBase
{
    private readonly UserId _user = EntityId.New<UserId>();
    private readonly Guid _bench = Guid.NewGuid();
    private readonly Guid _squat = Guid.NewGuid();
    private readonly Guid _run = Guid.NewGuid();

    // Monday to Sunday.
    private static readonly DateOnly WeekStart = new(2026, 3, 9);
    private static readonly DateOnly WeekEnd = new(2026, 3, 15);
    private static DateTime At(int month, int day, int hour = 18) => new(2026, month, day, hour, 0, 0, DateTimeKind.Utc);

    private readonly List<LoggedWorkoutData> _workouts = [];

    private IReadOnlyList<ExerciseData> Exercises =>
    [
        new() { Id = _bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new TargetMuscleData("Chest"), new TargetMuscleData("Triceps")] },
        new() { Id = _squat, Name = "Squat", Type = "Strength", TargetMuscles = [new TargetMuscleData("Quads")] },
        new() { Id = _run, Name = "Run", Type = "Cardio", TargetMuscles = [new TargetMuscleData("Legs")] },
    ];

    private GetPeriodSummary Build(int weeklyGoal = 0) =>
        new(StubCurrentUser.With(_user), new FakeTrainingHistoryQuery(_workouts, Exercises, weeklyGoal), UnitOfWork);

    private Task<GetPeriodSummaryOutput> Week(DateOnly? start = null) =>
        Build().Execute(new GetPeriodSummaryInput(start ?? WeekStart, (start ?? WeekStart).AddDays(6)));

    [Theory]
    [InlineData("Europe/Brussels", 1)]
    [InlineData(null, 0)]
    public async Task A_session_after_local_midnight_belongs_to_the_persons_own_day(string? zone, int sessions)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.SetTimeZone(zone);
        await UserRepository.Save(user);
        // 23:30 UTC on Sunday the 8th is 00:30 on Monday the 9th in Brussels (winter time): the first day of the week.
        _workouts.Add(new LoggedWorkoutData
        {
            Id = Guid.NewGuid(),
            UserId = user.Id.Value,
            LoggedAt = new DateTime(2026, 3, 8, 23, 30, 0, DateTimeKind.Utc),
            Name = "Session",
            LoggedExercises = [new LoggedExerciseData { Id = Guid.NewGuid(), ExerciseId = _bench, Sets = [Strength(5, 100m)] }],
        });

        var week = await new GetPeriodSummary(StubCurrentUser.With(user.Id), new FakeTrainingHistoryQuery(_workouts, Exercises, 0), UnitOfWork)
            .Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd));

        Assert.Equal(sessions, week.Current.Sessions);
    }

    private static LoggedSetData Strength(int reps, decimal kg, WeightUnit unit = WeightUnit.Kg, SetMarker? marker = null) => new()
    {
        Id = Guid.NewGuid(),
        Type = ExerciseType.Strength,
        Reps = reps,
        Weight = new WeightData { Value = kg, Unit = unit },
        Marker = marker,
    };

    private static LoggedSetData Cardio(decimal distance, DistanceUnit unit, int minutes) => new()
    {
        Id = Guid.NewGuid(),
        Type = ExerciseType.Cardio,
        Distance = new DistanceData { Value = distance, Unit = unit },
        Duration = TimeSpan.FromMinutes(minutes),
    };

    private void Log(DateTime at, Guid exercise, params LoggedSetData[] sets) =>
        _workouts.Add(new LoggedWorkoutData
        {
            Id = Guid.NewGuid(),
            UserId = _user.Value,
            LoggedAt = at,
            Name = "Session",
            LoggedExercises = [new LoggedExerciseData { Id = Guid.NewGuid(), ExerciseId = exercise, Sets = sets.ToList() }],
        });

    [Fact]
    public async Task A_week_with_workouts_gets_sessions_volume_and_sets_per_muscle_group_against_the_previous_week()
    {
        Log(At(3, 3), _bench, Strength(5, 80m), Strength(5, 80m));                                    // previous week
        Log(At(3, 10), _bench, Strength(10, 20m, marker: SetMarker.WarmUp), Strength(5, 100m), Strength(5, 90m));
        Log(At(3, 10, 20), _squat, Strength(5, 140m));                                                // same day: one active day
        Log(At(3, 12), _squat, Strength(5, 140m));
        Log(At(3, 20), _bench, Strength(5, 200m));                                                    // after the week

        var output = await Week();

        Assert.Equal(7, output.Days);
        Assert.Equal((3m, 2m, 4m), (output.Current.Sessions, output.Current.ActiveDays, output.Current.Sets));
        Assert.Equal(500m + 450m + 700m + 700m, output.Current.VolumeKg);
        Assert.Equal(["Arms", "Chest", "Legs"], output.Current.SetsByMuscleGroup.Select(g => g.MuscleGroup).Order());
        Assert.Equal(2m, output.Current.SetsByMuscleGroup.Single(g => g.MuscleGroup == "Legs").Sets);
        Assert.Equal(2m, output.Current.SetsByMuscleGroup.Single(g => g.MuscleGroup == "Chest").Sets);

        Assert.Equal((1m, 2m, 800m), (output.Previous.Sessions, output.Previous.Sets, output.Previous.VolumeKg));
        Assert.Equal(2m, output.Previous.SetsByMuscleGroup.Single(g => g.MuscleGroup == "Chest").Sets);
    }

    [Fact]
    public async Task Pounds_count_as_kilograms_and_cardio_distance_as_kilometres()
    {
        Log(At(3, 10), _bench, Strength(10, 100m, WeightUnit.Lbs));
        Log(At(3, 11), _run, Cardio(5m, DistanceUnit.Km, 30), Cardio(3m, DistanceUnit.Miles, 30));

        var output = await Week();

        Assert.Equal(453.6m, output.Current.VolumeKg);
        Assert.Equal(1m, output.Current.Cardio.Sessions);
        Assert.Equal(9.8m, output.Current.Cardio.DistanceKm);
        Assert.Equal(60m, output.Current.Cardio.DurationMinutes);
        Assert.DoesNotContain(output.Current.SetsByMuscleGroup, g => g.MuscleGroup == "Legs");
    }

    [Fact]
    public async Task A_pr_is_a_best_weight_that_beats_everything_before_the_period()
    {
        Log(At(2, 20), _bench, Strength(5, 90m));
        Log(At(2, 21), _squat, Strength(5, 100m));
        Log(At(3, 10), _bench, Strength(5, 95m), Strength(3, 100m));
        Log(At(3, 11), _bench, Strength(1, 100m));          // ties its own best: counted once, first date
        Log(At(3, 12), _squat, Strength(5, 100m));          // equals the old best: no PR
        Log(At(3, 13), _run, Cardio(5m, DistanceUnit.Km, 30));

        var output = await Week();

        var pr = Assert.Single(output.Prs);
        Assert.Equal(("Bench press", 100m, 90m, new DateOnly(2026, 3, 10)), (pr.ExerciseName, pr.WeightKg, pr.PreviousBestKg, pr.Date));
    }

    [Fact]
    public async Task A_first_ever_lift_is_not_a_pr_and_warm_ups_never_are()
    {
        Log(At(3, 10), _bench, Strength(5, 60m), Strength(5, 500m, marker: SetMarker.WarmUp));
        Log(At(3, 3), _squat, Strength(5, 100m));
        Log(At(3, 11), _squat, Strength(5, 120m, marker: SetMarker.WarmUp));

        var output = await Week();

        Assert.Empty(output.Prs);
    }

    [Fact]
    public async Task Goal_progress_compares_active_days_with_the_weekly_goal_scaled_to_the_period()
    {
        Log(At(3, 10), _bench, Strength(5, 60m));
        Log(At(3, 11), _bench, Strength(5, 60m));
        Log(At(3, 12), _bench, Strength(5, 60m));

        var week = await Build(weeklyGoal: 3).Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd));
        var short_ = await Build(weeklyGoal: 4).Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd));
        var fortnight = await Build(weeklyGoal: 3).Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd.AddDays(7)));
        var noGoal = await Build(weeklyGoal: 0).Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd));

        Assert.Equal(new GoalProgress(3, 3, 3, true), week.Goal);
        Assert.Equal(new GoalProgress(4, 4, 3, false), short_.Goal);
        Assert.Equal(new GoalProgress(3, 6, 3, false), fortnight.Goal);
        Assert.Null(noGoal.Goal);
    }

    [Fact]
    public async Task Health_averages_and_weight_change_are_included_when_there_is_data()
    {
        var night = (int day, int asleep) =>
        {
            var end = At(3, day, 6);
            return SleepSession.Create(_user, HealthDataSource.Oura, $"n{day}", end.AddHours(-8), end, 0, asleepMin: asleep);
        };
        await SleepSessionRepository.Save(night(10, 420));
        await SleepSessionRepository.Save(night(11, 480));
        await SleepSessionRepository.Save(night(2, 300));       // previous week
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user, new DateOnly(2026, 3, 10), HealthDataSource.Ingest, "h1", restingHr: 50));
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user, new DateOnly(2026, 3, 12), HealthDataSource.Ingest, "h2", restingHr: 54));
        await DailyActivityRepository.Save(DailyActivity.Create(_user, new DateOnly(2026, 3, 10), HealthDataSource.Ingest, "a1", steps: 8000));
        await DailyActivityRepository.Save(DailyActivity.Create(_user, new DateOnly(2026, 3, 11), HealthDataSource.Ingest, "a2", steps: 10000));
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user, new DateOnly(2026, 3, 6), 81m, null, BodyMeasurementSource.Manual));
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user, new DateOnly(2026, 3, 9), 80.5m, null, BodyMeasurementSource.Manual));
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user, new DateOnly(2026, 3, 14), 80m, null, BodyMeasurementSource.Manual));

        var health = (await Week()).Current.Health;

        Assert.Equal((450m, 52m, 9000m), (health.AvgSleepMinutes, health.AvgRestingHr, health.AvgSteps));
        Assert.Equal((80m, -1m), (health.WeightKg, health.WeightChangeKg));
    }

    [Fact]
    public async Task Health_figures_are_empty_when_nothing_was_recorded()
    {
        Log(At(3, 10), _bench, Strength(5, 60m));

        var health = (await Week()).Current.Health;

        Assert.Equal(new HealthSummary(null, null, null, null, null), health);
    }

    [Fact]
    public async Task Another_users_health_data_is_left_out()
    {
        await HeartMetricsRepository.Save(HeartMetrics.Create(EntityId.New<UserId>(), new DateOnly(2026, 3, 10), HealthDataSource.Ingest, "h1", restingHr: 40));

        Assert.Null((await Week()).Current.Health.AvgRestingHr);
    }

    [Fact]
    public async Task The_average_covers_the_four_periods_before_and_skips_those_before_the_first_workout()
    {
        Log(At(2, 24), _bench, Strength(10, 10m));      // two weeks back: 100
        Log(At(3, 3), _bench, Strength(10, 30m), Strength(10, 30m));   // previous week: 600, 2 sets
        Log(At(3, 10), _bench, Strength(10, 10m));

        var output = await Week();

        // Week -4 (Feb 9..15) and week -3 (Feb 16..22) end before the first workout; weeks -2 and -1 count.
        Assert.Equal(2, output.AveragePeriods);
        Assert.Equal((1m, 350m, 1.5m), (output.Average.Sessions, output.Average.VolumeKg, output.Average.Sets));
    }

    [Fact]
    public async Task Without_history_the_average_is_empty()
    {
        var output = await Week();

        Assert.Equal(0, output.AveragePeriods);
        Assert.Equal(0m, output.Average.Sessions);
        Assert.Empty(output.Average.SetsByMuscleGroup);
    }

    [Fact]
    public async Task The_average_of_muscle_group_sets_counts_periods_without_that_group_as_zero()
    {
        Log(At(3, 2), _bench, Strength(5, 60m), Strength(5, 60m), Strength(5, 60m));    // previous week: 3 chest sets
        Log(At(2, 24), _squat, Strength(5, 60m));                                      // two weeks back: 1 leg set

        var average = (await Week()).Average;

        Assert.Equal(1.5m, average.SetsByMuscleGroup.Single(g => g.MuscleGroup == "Chest").Sets);
        Assert.Equal(0.5m, average.SetsByMuscleGroup.Single(g => g.MuscleGroup == "Legs").Sets);
    }

    [Fact]
    public async Task Any_period_length_works_with_a_previous_period_of_equal_length()
    {
        Log(At(2, 10), _bench, Strength(5, 100m));
        Log(At(3, 10), _bench, Strength(5, 100m));
        Log(At(3, 11), _bench, Strength(5, 110m));

        var march = await Build().Execute(new GetPeriodSummaryInput(new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 31)));

        Assert.Equal(31, march.Days);
        Assert.Equal(2m, march.Current.Sessions);
        Assert.Equal(1m, march.Previous.Sessions);      // Jan 29 .. Feb 28 holds the Feb 10 log
        Assert.Single(march.Prs);
    }

    /// <summary>Bench every 5 days, e1RM wobbling ±2 kg around 100 kg, then a PR in the week at <paramref name="prKg"/>.</summary>
    private async Task<GetPeriodSummaryOutput> WeekWithPr(decimal prKg, bool insights = true)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (!insights) user.UpdatePreferences(new PreferenceChanges { Insights = false });
        await UserRepository.Save(user);
        for (var i = 1; i <= 14; i++)
            _workouts.Add(new LoggedWorkoutData
            {
                Id = Guid.NewGuid(),
                UserId = user.Id.Value,
                LoggedAt = WeekStart.AddDays(-i * 5).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc),
                Name = "Session",
                LoggedExercises = [new LoggedExerciseData { Id = Guid.NewGuid(), ExerciseId = _bench, Sets = [Strength(1, i % 2 == 0 ? 102m : 98m)] }],
            });
        _workouts.Add(new LoggedWorkoutData
        {
            Id = Guid.NewGuid(),
            UserId = user.Id.Value,
            LoggedAt = At(3, 10),
            Name = "Session",
            LoggedExercises = [new LoggedExerciseData { Id = Guid.NewGuid(), ExerciseId = _bench, Sets = [Strength(1, prKg)] }],
        });
        return await new GetPeriodSummary(StubCurrentUser.With(user.Id), new FakeTrainingHistoryQuery(_workouts, Exercises, 0), UnitOfWork)
            .Execute(new GetPeriodSummaryInput(WeekStart, WeekEnd));
    }

    [Fact]
    public async Task A_pr_barely_above_the_old_best_is_within_the_normal_range() =>
        Assert.False((await WeekWithPr(103m)).Prs.Single().ClearChange);

    [Fact]
    public async Task A_pr_far_above_the_old_best_is_a_clear_change() =>
        Assert.True((await WeekWithPr(110m)).Prs.Single().ClearChange);

    [Fact]
    public async Task With_insights_off_a_pr_is_still_found_but_not_tagged()
    {
        var pr = (await WeekWithPr(110m, insights: false)).Prs.Single();
        Assert.Null(pr.ClearChange);
    }

    [Fact]
    public async Task A_backwards_or_overlong_period_is_rejected()
    {
        await Assert.ThrowsAsync<BloomGeneralException>(() => Build().Execute(new GetPeriodSummaryInput(WeekEnd, WeekStart)));
        await Assert.ThrowsAsync<BloomGeneralException>(() =>
            Build().Execute(new GetPeriodSummaryInput(WeekStart, WeekStart.AddDays(GetPeriodSummary.MaxDays))));
    }

    [Fact]
    public async Task Helping_muscles_get_half_sets_and_weighing_more_is_no_record()
    {
        Log(At(3, 2), _bench, Strength(8, 10m) with { LoadKg = 90m });
        Log(At(3, 10), _bench, Strength(8, 10m) with { LoadKg = 91m }, Strength(8, 10m) with { LoadKg = 91m }, Strength(8, 10m) with { LoadKg = 91m });

        var output = await Week();

        Assert.Equal([("Chest", 3m), ("Arms", 1.5m)], output.Current.SetsByMuscleGroup.Select(g => (g.MuscleGroup, g.Sets)));
        Assert.Empty(output.Prs);
    }
}
