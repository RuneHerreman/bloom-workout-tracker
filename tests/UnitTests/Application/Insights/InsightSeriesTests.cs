using Bloom.Application.Contracts;
using Bloom.Application.Insights;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Users;

namespace UnitTests.Application.Insights;

/// <summary>The series behind the Insights graphs: buckets, records, estimated 1RM, sets per area and cardio pace.</summary>
public sealed class InsightSeriesTests
{
    private static readonly Guid User = Guid.NewGuid();
    private static readonly Guid Bench = Guid.NewGuid();
    private static readonly Guid Squat = Guid.NewGuid();
    private static readonly Guid Run = Guid.NewGuid();

    private static readonly ExerciseData[] Exercises =
    [
        new() { Id = Bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new("Chest"), new("Triceps")] },
        new() { Id = Squat, Name = "Squat", Type = "Strength", TargetMuscles = [new("Quads")] },
        new() { Id = Run, Name = "Run", Type = "Cardio", TargetMuscles = [new("Legs")] },
    ];

    // Monday 2 November 2026 onwards.
    private static DateTime On(int month, int day) => new(2026, month, day, 18, 0, 0, DateTimeKind.Utc);

    private static TrainingSetData Lift(Guid workout, DateTime at, Guid exercise, int reps, decimal kg, int? rir = null, SetMarker? marker = null, WeightUnit unit = WeightUnit.Kg) =>
        new(workout, at, exercise, ExerciseType.Strength, marker, reps, rir, new WeightData { Value = kg, Unit = unit }, null, null);

    private static TrainingSetData Cardio(Guid workout, DateTime at, decimal km, int minutes) =>
        new(workout, at, Run, ExerciseType.Cardio, null, null, null, null, new DistanceData { Value = km }, TimeSpan.FromMinutes(minutes));

    private static readonly Guid W1 = Guid.NewGuid(), W2 = Guid.NewGuid(), W3 = Guid.NewGuid(), W4 = Guid.NewGuid();

    private static List<TrainingSetData> History() =>
    [
        Lift(W1, On(11, 2), Bench, 5, 100, rir: 2),
        Lift(W1, On(11, 2), Bench, 10, 60, marker: SetMarker.WarmUp),
        Lift(W1, On(11, 2), Squat, 5, 140, rir: 1),
        Lift(W2, On(11, 4), Bench, 5, 105, rir: 2),
        Cardio(W3, On(11, 10), 5, 25),
        Lift(W4, On(11, 11), Bench, 3, 100, rir: 1),
        Lift(W4, On(11, 11), Squat, 3, 150),
    ];

    private static GetTrainingSeries Training(List<TrainingSetData> sets, int goal = 3) =>
        new(StubCurrentUser.With(User), new FakeTrainingSetsQuery(sets), new MockFindUsersQuery([new UserData { Id = User, ActiveDays = goal }]));

    [Fact]
    public async Task A_set_after_local_midnight_lands_in_the_persons_own_week()
    {
        var early = Lift(W2, On(11, 3), Bench, 5, 100);
        // 23:30 UTC on Sunday 8 November is 00:30 on Monday the 9th in Brussels: the query hands over that local day.
        var late = Lift(W1, new DateTime(2026, 11, 8, 23, 30, 0, DateTimeKind.Utc), Bench, 5, 100) with { LocalDay = new DateOnly(2026, 11, 9) };

        var weeks = await Training([early, late]).Execute(new GetTrainingSeriesInput(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));
        var utc = await Training([early, late with { LocalDay = null }]).Execute(new GetTrainingSeriesInput(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));

        Assert.Equal([1, 1], weeks.Points.Select(p => p.Workouts));
        Assert.Equal([2, 0], utc.Points.Select(p => p.Workouts));
    }

    [Fact]
    public async Task Effort_takes_the_workouts_own_rating_when_none_of_its_sets_has_rir()
    {
        var rated = Lift(W1, On(11, 3), Bench, 5, 100) with { Rir = null, SessionRpe = 8 };
        var both = Lift(W2, On(11, 10), Bench, 5, 100) with { Rir = 1, SessionRpe = 5 };
        var alsoBoth = both with { Rir = null };

        var o = await Training([rated, rated, both, alsoBoth]).Execute(new GetTrainingSeriesInput(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));

        Assert.Equal([2m, 1m], o.Points.Select(p => p.AvgRir));
    }

    [Fact]
    public async Task Training_counts_workouts_sets_volume_effort_and_records_per_week()
    {
        var o = await Training(History()).Execute(new GetTrainingSeriesInput(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));

        Assert.Equal(3, o.WeeklyGoal);
        Assert.Equal([new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 9)], o.Points.Select(p => p.Start));
        var first = o.Points[0];
        Assert.Equal(2, first.Workouts);
        Assert.Equal(3, first.Sets); // the warm-up doesn't count
        Assert.Equal(5 * 100 + 5 * 140 + 5 * 105, first.VolumeKg);
        Assert.Equal(1.7m, first.AvgRir); // (2 + 1 + 2) / 3
        Assert.Equal(1, first.Records); // bench 105 beats 100; the first sessions aren't records
        var second = o.Points[1];
        Assert.Equal(2, second.Workouts); // the run counts as a workout
        Assert.Equal(2, second.Sets); // cardio isn't a working set here
        Assert.Equal(1, second.Records); // squat 150 > 140; bench 100 isn't
    }

    [Fact]
    public async Task All_starts_at_the_first_logged_set_and_daily_points_are_capped()
    {
        var all = await Training(History()).Execute(new GetTrainingSeriesInput(null, new DateOnly(2026, 11, 30), InsightBucket.Month));
        Assert.Equal(new DateOnly(2026, 11, 2), all.From);
        Assert.Equal([new DateOnly(2026, 11, 1)], all.Points.Select(p => p.Start));

        await Assert.ThrowsAsync<BloomGeneralException>(() => Training([Lift(W1, On(1, 1).AddYears(-2), Bench, 5, 100), .. History()])
            .Execute(new GetTrainingSeriesInput(null, new DateOnly(2026, 11, 30), InsightBucket.Day)));
    }

    [Fact]
    public void E1rm_matches_the_frontend_formula()
    {
        Assert.Equal(100m, InsightSeries.E1rm(100, 1, null));
        // 5 reps + 2 in reserve = 7 to failure: (1 + 7/30 + 36/30) / 2 = 1.21666…
        Assert.Equal(121.67m, decimal.Round(InsightSeries.E1rm(100, 5, 2), 2));
        // Capped at 15 reps to failure.
        Assert.Equal(InsightSeries.E1rm(50, 15, null), InsightSeries.E1rm(50, 30, null));
    }

    [Fact]
    public async Task Lifts_default_to_the_most_trained_and_mark_e1rm_records()
    {
        var useCase = new GetLiftSeries(StubCurrentUser.With(User), new FakeTrainingSetsQuery(History()), new MockSearchExerciseCatalogQuery(Exercises));
        var o = await useCase.Execute(new GetLiftSeriesInput(null, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30)));

        Assert.Equal(["Bench press", "Squat"], o.Lifts.Select(l => l.Name));
        Assert.Equal(Bench, o.Selected);
        Assert.Equal([false, true, false], o.Sessions.Select(s => s.IsRecord));
        Assert.Equal(105m, o.Sessions[1].HeaviestKg);
        Assert.Equal(3, o.Lifts[0].Spark.Count);

        var squat = await useCase.Execute(new GetLiftSeriesInput(Squat, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30)));
        Assert.Equal(Squat, squat.Selected);
        Assert.Equal(2, squat.Sessions.Count);
    }

    [Fact]
    public async Task Muscles_count_a_set_fully_where_the_exercise_mainly_works_and_half_where_it_helps()
    {
        var useCase = new GetMuscleSeries(StubCurrentUser.With(User), new FakeTrainingSetsQuery(History()), new MockSearchExerciseCatalogQuery(Exercises));
        var o = await useCase.Execute(new GetMuscleSeriesInput("arms", new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));

        var sets = o.Muscles.ToDictionary(m => m.Muscle, m => m.Sets);
        Assert.Equal(3, sets["Chest"]);
        Assert.Equal(1.5m, sets["Arms"]); // triceps help in 3 bench sets
        Assert.Equal(2, sets["Legs"]); // quads; the run is cardio
        Assert.Equal(0, sets["Core"]);
        Assert.Equal("Arms", o.Selected);
        Assert.Equal([1m, 0.5m], o.Points.Select(p => p.Sets));
    }

    [Fact]
    public async Task Cardio_sums_distance_time_and_pace()
    {
        var useCase = new GetCardioSeries(StubCurrentUser.With(User), new FakeTrainingSetsQuery(History()), new MockSearchExerciseCatalogQuery(Exercises));
        var o = await useCase.Execute(new GetCardioSeriesInput(Run, new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));

        Assert.Equal(Run, o.Selected);
        var run = Assert.Single(o.Activities);
        Assert.Equal(5m, run.DistanceKm);
        Assert.Equal([0m, 5m], o.Points.Select(p => p.DistanceKm));
        Assert.Equal(300m, o.Points[1].PaceSecPerKm); // 25 min over 5 km
        Assert.Single(o.Sessions);
    }

    /// <summary>Goals keep their own copy of the formula: the two have to give the same number while it holds.</summary>
    [Fact]
    public void The_goals_one_rep_max_agrees_up_to_the_reliable_reps()
    {
        for (var reps = 1; reps <= Bloom.Application.Goals.OneRepMax.ReliableReps; reps++)
            Assert.Equal((double)InsightSeries.E1rm(100, reps, null), Bloom.Application.Goals.OneRepMax.Estimate(100, reps, null)!.Value, 0.001);
    }

    [Fact]
    public async Task On_a_bodyweight_exercise_weighing_more_is_not_a_record_but_adding_weight_is()
    {
        TrainingSetData PullUp(int day, decimal added, decimal body) => Lift(Guid.NewGuid(), On(11, day), Bench, 8, added) with { LoadKg = body + added };
        List<TrainingSetData> sets = [PullUp(2, 10, 80), PullUp(4, 10, 81), PullUp(6, 10, 82), PullUp(9, 15, 80)];

        var weeks = await Training(sets).Execute(new GetTrainingSeriesInput(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 15), InsightBucket.Week));
        var lift = await new GetLiftSeries(StubCurrentUser.With(User), new FakeTrainingSetsQuery(sets), new MockSearchExerciseCatalogQuery(Exercises))
            .Execute(new GetLiftSeriesInput(Bench, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30)));

        Assert.Equal([0, 1], weeks.Points.Select(p => p.Records));
        Assert.Equal([false, false, false, true], lift.Sessions.Select(s => s.IsRecord));
    }
}
