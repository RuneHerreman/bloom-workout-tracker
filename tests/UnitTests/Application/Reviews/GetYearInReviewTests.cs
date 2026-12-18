using Bloom.Application.Contracts;
using Bloom.Application.Reviews;
using Bloom.Application.TrainingLoad;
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

/// <summary>The year in review (#84): the year's totals plus the extras only a year has.</summary>
public sealed class GetYearInReviewTests : ApplicationTestBase
{
    private readonly UserId _user = EntityId.New<UserId>();
    private readonly Guid _bench = Guid.NewGuid();
    private readonly Guid _squat = Guid.NewGuid();
    private readonly Guid _run = Guid.NewGuid();
    private readonly List<LoggedWorkoutData> _workouts = [];

    private DateTimeOffset _now = new(2027, 2, 1, 12, 0, 0, TimeSpan.Zero);

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static DateTime At(int year, int month, int day) => new(year, month, day, 18, 0, 0, DateTimeKind.Utc);

    private IReadOnlyList<ExerciseData> Exercises =>
    [
        new() { Id = _bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new TargetMuscleData("Chest")] },
        new() { Id = _squat, Name = "Squat", Type = "Strength", TargetMuscles = [new TargetMuscleData("Quads")] },
        new() { Id = _run, Name = "Run", Type = "Cardio", TargetMuscles = [new TargetMuscleData("Legs")] },
    ];

    private Task<GetYearInReviewOutput> Review(int year = 2026, int weeklyGoal = 0)
    {
        var history = new FakeTrainingHistoryQuery(_workouts, Exercises, weeklyGoal);
        var summary = new GetPeriodSummary(StubCurrentUser.With(_user), history, UnitOfWork);
        return new GetYearInReview(StubCurrentUser.With(_user), UnitOfWork, history, summary, new TrainingLoadOptions(), new FixedTime(_now)).Execute(new GetYearInReviewInput(year));
    }

    private static LoggedSetData Lift(int reps, decimal kg, SetMarker? marker = null) => new()
    {
        Id = Guid.NewGuid(),
        Type = ExerciseType.Strength,
        Reps = reps,
        Marker = marker,
        Weight = new WeightData { Value = kg, Unit = WeightUnit.Kg },
    };

    private static LoggedSetData Jog(decimal km, int minutes) => new()
    {
        Id = Guid.NewGuid(),
        Type = ExerciseType.Cardio,
        Distance = new DistanceData { Value = km, Unit = DistanceUnit.Km },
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
    public async Task A_year_of_data_gets_totals_hours_top_exercises_and_prs()
    {
        Log(At(2025, 12, 20), _bench, Lift(5, 90m));
        Log(At(2026, 1, 5), _bench, Lift(5, 100m), Lift(5, 100m, SetMarker.WarmUp));
        Log(At(2026, 3, 10), _bench, Lift(5, 100m), Lift(5, 100m));
        Log(At(2026, 3, 12), _squat, Lift(5, 140m));
        Log(At(2026, 5, 1), _run, Jog(10m, 55), Jog(5m, 25));
        Log(At(2027, 1, 1), _bench, Lift(5, 500m));

        var year = await Review();

        Assert.Equal(2026, year.Year);
        Assert.Equal((4m, 4m), (year.Current.Sessions, year.Current.ActiveDays));
        Assert.Equal(500m + 1000m + 700m, year.Current.VolumeKg);
        Assert.Equal((15m, 80m), (year.Current.Cardio.DistanceKm, year.Current.Cardio.DurationMinutes));
        Assert.Equal(80 + 5 * 3, year.TrainingMinutes); // 80 minutes of running and five strength sets, the warm-up included
        Assert.Equal(1m, year.Previous.Sessions);

        Assert.Equal(["Bench press", "Run", "Squat"], year.TopExercises.Select(e => e.Name));
        var bench = year.TopExercises[0];
        Assert.Equal((2, 3), (bench.Sessions, bench.Sets));

        var pr = Assert.Single(year.Prs);
        Assert.Equal(("Bench press", 100m, 90m), (pr.ExerciseName, pr.WeightKg, pr.PreviousBestKg));
    }

    [Theory]
    [InlineData("Europe/Brussels", 0)]
    [InlineData(null, 1)]
    public async Task A_session_in_the_last_hour_of_the_year_counts_on_the_persons_own_new_year(string? zone, int sessions)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.SetTimeZone(zone);
        await UserRepository.Save(user);
        // 23:30 UTC on New Year's Eve is 00:30 on the 1st in Brussels.
        _workouts.Add(new LoggedWorkoutData
        {
            Id = Guid.NewGuid(),
            UserId = user.Id.Value,
            LoggedAt = new DateTime(2026, 12, 31, 23, 30, 0, DateTimeKind.Utc),
            Name = "Session",
            LoggedExercises = [new LoggedExerciseData { Id = Guid.NewGuid(), ExerciseId = _bench, Sets = [Lift(5, 100m)] }],
        });
        var history = new FakeTrainingHistoryQuery(_workouts, Exercises, 0);
        var summary = new GetPeriodSummary(StubCurrentUser.With(user.Id), history, UnitOfWork);

        var year = await new GetYearInReview(StubCurrentUser.With(user.Id), UnitOfWork, history, summary, new TrainingLoadOptions(), new FixedTime(_now))
            .Execute(new GetYearInReviewInput(2026));

        Assert.Equal((sessions, sessions), ((int)year.Current.Sessions, year.ActiveDays.Count));
    }

    [Fact]
    public async Task A_year_still_going_is_compared_with_the_same_dates_last_year()
    {
        _now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
        Log(At(2025, 1, 1), _bench, Lift(5, 100m));
        Log(At(2025, 6, 15), _bench, Lift(5, 100m));
        Log(At(2025, 6, 16), _bench, Lift(5, 100m));    // later than today's date: not yet
        Log(At(2025, 12, 1), _bench, Lift(5, 100m));
        Log(At(2026, 3, 1), _bench, Lift(5, 100m));

        Assert.Equal(2m, (await Review()).Previous.Sessions);
        Assert.Equal(0m, (await Review(2025)).Previous.Sessions);
    }

    [Fact]
    public async Task A_finished_year_is_compared_with_the_whole_year_before_leap_years_included()
    {
        _now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
        Log(At(2024, 1, 1), _bench, Lift(5, 100m));    // 2024 has 366 days
        Log(At(2024, 12, 31), _bench, Lift(5, 100m));
        Log(At(2025, 3, 1), _bench, Lift(5, 100m));

        Assert.Equal(2m, (await Review(2025)).Previous.Sessions);
    }

    [Fact]
    public async Task The_longest_streak_is_the_most_consecutive_days_inside_the_year_and_same_day_sessions_count_once()
    {
        Log(At(2025, 12, 31), _bench, Lift(5, 60m));   // before the year: not part of the streak
        Log(At(2026, 1, 1), _bench, Lift(5, 60m));
        Log(At(2026, 1, 2), _bench, Lift(5, 60m));
        Log(At(2026, 4, 10), _bench, Lift(5, 60m));
        Log(At(2026, 4, 11), _squat, Lift(5, 60m));
        Log(At(2026, 4, 11), _bench, Lift(5, 60m));    // second session the same day
        Log(At(2026, 4, 12), _bench, Lift(5, 60m));
        Log(At(2026, 4, 14), _bench, Lift(5, 60m));

        var year = await Review();

        Assert.Equal(new YearStreak(3, new DateOnly(2026, 4, 10), new DateOnly(2026, 4, 12)), year.LongestStreak);
        Assert.Equal(2, year.ActiveDays.Single(d => d.Date == new DateOnly(2026, 4, 11)).Sessions);
        Assert.Equal(6, year.ActiveDays.Count);
    }

    [Fact]
    public async Task The_best_month_has_the_most_sessions_with_volume_as_tiebreak()
    {
        Log(At(2026, 2, 3), _bench, Lift(5, 100m));
        Log(At(2026, 2, 4), _bench, Lift(5, 100m));
        Log(At(2026, 6, 3), _bench, Lift(5, 60m));
        Log(At(2026, 6, 4), _bench, Lift(5, 60m));
        Log(At(2026, 9, 9), _bench, Lift(5, 300m));

        var year = await Review();

        Assert.Equal(new YearBestMonth(2, 2, 1000m), year.BestMonth);
        Assert.Equal([0, 2, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0], year.SessionsByMonth);
    }

    [Fact]
    public async Task An_empty_year_has_no_best_month_streak_or_extras_but_still_returns_twelve_months()
    {
        var year = await Review();

        Assert.Null(year.BestMonth);
        Assert.Equal(0, year.LongestStreak.Days);
        Assert.Empty(year.TopExercises);
        Assert.Empty(year.ActiveDays);
        Assert.Empty(year.Prs);
        Assert.Equal(12, year.SessionsByMonth.Count);
        Assert.Null(year.GoalWeeks);
    }

    [Fact]
    public async Task Goal_weeks_count_whole_weeks_in_the_year_that_reached_the_weekly_goal()
    {
        // 2026 starts on a Thursday: the first whole week is Monday 5 January.
        Log(At(2026, 1, 1), _bench, Lift(5, 60m));     // partial first week: not counted
        Log(At(2026, 1, 5), _bench, Lift(5, 60m));
        Log(At(2026, 1, 7), _bench, Lift(5, 60m));
        Log(At(2026, 1, 12), _bench, Lift(5, 60m));    // only one day that week

        var year = await Review(weeklyGoal: 2);

        Assert.Equal(new YearGoalWeeks(2, 51, 1), year.GoalWeeks);
        Assert.NotNull(year.Goal);
    }

    [Fact]
    public async Task Sleep_and_weight_come_with_the_year_from_the_period_summary()
    {
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.Oura, "n1", new DateTime(2026, 5, 31, 22, 0, 0, DateTimeKind.Utc), new DateTime(2026, 6, 1, 6, 0, 0, DateTimeKind.Utc), 0, asleepMin: 420));
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user, new DateOnly(2026, 2, 1), 82m, null, BodyMeasurementSource.Manual));
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(_user, new DateOnly(2026, 11, 1), 79.5m, null, BodyMeasurementSource.Manual));

        var year = await Review();

        Assert.Equal(420m, year.Current.Health.AvgSleepMinutes);
        Assert.Equal(79.5m, year.Current.Health.WeightKg);
    }

    [Theory]
    [InlineData(1999)]
    [InlineData(2101)]
    public async Task A_year_outside_the_supported_range_is_refused(int year) =>
        await Assert.ThrowsAsync<BloomGeneralException>(() => Review(year));
}
