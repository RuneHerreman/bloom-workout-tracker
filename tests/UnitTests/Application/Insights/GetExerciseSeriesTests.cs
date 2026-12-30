using Bloom.Application.Contracts;
using Bloom.Application.Insights;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Insights;

/// <summary>How much of one exercise was done, with training and everyday activity apart (#393).</summary>
public sealed class GetExerciseSeriesTests : ApplicationTestBase
{
    private static readonly Guid Bench = Guid.NewGuid(), Squat = Guid.NewGuid(), Ride = Guid.NewGuid();
    private static readonly DateOnly From = new(2026, 11, 2), To = new(2026, 11, 15); // two weeks from a Monday
    private static readonly ExerciseData[] Exercises =
    [
        new() { Id = Bench, Name = "Bench press", Type = "Strength" },
        new() { Id = Squat, Name = "Squat", Type = "Strength" },
        new() { Id = Ride, Name = "Road cycling", Type = "Cardio" },
    ];

    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeTrainingSetsQuery _sets = new();

    private static DateTime On(int day, int month = 11) => new(2026, month, day, 18, 0, 0, DateTimeKind.Utc);

    private void Lift(Guid exercise, int day, int reps, decimal kg, SetMarker? marker = null, Guid? workout = null, int month = 11) =>
        _sets.Sets.Add(new TrainingSetData(workout ?? Guid.NewGuid(), On(day, month), exercise, ExerciseType.Strength, marker, reps, null, new WeightData { Value = kg }, null, null));

    private void Cycle(int day, decimal? km, int minutes, bool everyday = false) =>
        (everyday ? _sets.Everyday : _sets.Sets).Add(new TrainingSetData(Guid.NewGuid(), On(day), Ride, ExerciseType.Cardio, null, null, null, null,
            km is { } d ? new DistanceData { Value = d } : null, TimeSpan.FromMinutes(minutes)));

    private async Task<GetExerciseSeriesOutput> Get(Guid? exercise = null, ExerciseMeasure? total = null, DateOnly? from = null)
    {
        await UserRepository.Save(_user);
        return await new GetExerciseSeries(UnitOfWork, StubCurrentUser.With(_user.Id), _sets, new MockSearchExerciseCatalogQuery(Exercises))
            .Execute(new GetExerciseSeriesInput(exercise, total, from ?? From, To, InsightBucket.Week));
    }

    [Fact]
    public async Task A_strength_exercise_has_its_working_sets_and_volume_per_week()
    {
        var first = Guid.NewGuid();
        Lift(Bench, 2, 10, 60, SetMarker.WarmUp, first);
        Lift(Bench, 2, 5, 100, workout: first);
        Lift(Bench, 2, 5, 90, workout: first);
        Lift(Bench, 10, 8, 80);
        Lift(Squat, 10, 5, 140);

        var o = await Get(Bench);

        Assert.Equal((Bench, ExerciseMeasure.Strength), (o.Selected!.Value, o.Measure!.Value));
        Assert.Equal([2, 1], o.Points.Select(p => p.All.Sets));
        Assert.Equal([950m, 640m], o.Points.Select(p => p.All.VolumeKg));
        Assert.Equal([640m, 950m], o.Sessions.Select(s => s.VolumeKg)); // newest first
    }

    [Fact]
    public async Task Everyday_and_training_are_apart_and_together()
    {
        Cycle(3, 30, 60);
        Cycle(4, 5, 20, everyday: true);
        Cycle(5, null, 15, everyday: true);

        var o = await Get(Ride);

        var week = o.Points[0];
        Assert.True(o.HasEveryday);
        Assert.Equal((1, 30m, 60m, 120m), (week.Training.Sessions, week.Training.DistanceKm, week.Training.Minutes, week.Training.PaceSecPerKm));
        // The ride without a distance has time but no pace.
        Assert.Equal((2, 5m, 35m, 240m), (week.Everyday.Sessions, week.Everyday.DistanceKm, week.Everyday.Minutes, week.Everyday.PaceSecPerKm));
        Assert.Equal((3, 35m, 95m, 137m), (week.All.Sessions, week.All.DistanceKm, week.All.Minutes, week.All.PaceSecPerKm)); // 80 min over 35 km
        Assert.Equal([WorkoutKind.Everyday, WorkoutKind.Everyday, WorkoutKind.Workout], o.Sessions.Select(s => s.Kind));
    }

    [Fact]
    public async Task With_everyday_activity_off_only_training_is_left()
    {
        Cycle(3, 30, 60);
        Cycle(4, 5, 20, everyday: true);
        _user.UpdatePreferences(new PreferenceChanges { EverydayActivityModule = false });

        var o = await Get(Ride);

        Assert.False(o.HasEveryday);
        Assert.Equal((1, 30m), (o.Points[0].All.Sessions, o.Points[0].All.DistanceKm));
    }

    [Fact]
    public async Task It_opens_on_the_exercise_done_most()
    {
        Lift(Bench, 2, 5, 100);
        Cycle(3, 30, 60);
        Cycle(4, 5, 20, everyday: true);

        var o = await Get();

        Assert.Equal(Ride, o.Selected);
        Assert.Equal([("Road cycling", 2), ("Bench press", 1)], o.Exercises.Select(e => (e.Name, e.Sessions)));
    }

    [Fact]
    public async Task With_cardio_off_no_cardio_is_offered()
    {
        Lift(Bench, 2, 5, 100);
        Cycle(3, 30, 60);
        Cycle(4, 30, 60);
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        Assert.Equal(["Bench press"], (await Get()).Exercises.Select(e => e.Name));
        Assert.Equal(Bench, (await Get(Ride)).Selected);
        Assert.Empty((await Get(total: ExerciseMeasure.Cardio)).Sessions);
    }

    [Fact]
    public async Task A_total_holds_every_exercise_of_its_kind_and_counts_a_workout_once()
    {
        var workout = Guid.NewGuid();
        Lift(Bench, 2, 5, 100, workout: workout);
        Lift(Squat, 2, 5, 140, workout: workout);
        Cycle(3, 30, 60);

        var strength = await Get(total: ExerciseMeasure.Strength);
        var cardio = await Get(total: ExerciseMeasure.Cardio);

        Assert.Null(strength.Selected);
        Assert.Equal((1, 2, 1200m, 0m), (strength.Points[0].All.Sessions, strength.Points[0].All.Sets, strength.Points[0].All.VolumeKg, strength.Points[0].All.DistanceKm));
        Assert.Equal((1, 0, 30m), (cardio.Points[0].All.Sessions, cardio.Points[0].All.Sets, cardio.Points[0].All.DistanceKm));
    }

    [Fact]
    public async Task An_exercise_not_done_in_the_period_stays_picked_and_says_when_it_last_was()
    {
        Lift(Squat, 1, 5, 140, month: 9);
        Lift(Bench, 2, 5, 100);

        var o = await Get(Squat);

        Assert.Equal(Squat, o.Selected);
        Assert.Empty(o.Sessions);
        Assert.Equal((0, new DateOnly(2026, 9, 1)), o.Exercises.Where(e => e.ExerciseId == Squat).Select(e => (e.Sessions, e.LastDay)).Single());
    }

    [Fact]
    public async Task The_list_holds_every_exercise_in_the_same_order_for_every_period()
    {
        Lift(Squat, 1, 5, 140, month: 1);
        Lift(Bench, 1, 5, 100, month: 10);
        Lift(Bench, 3, 5, 100, month: 10);
        Cycle(3, 30, 60);

        var (weeks, year) = (await Get(), await Get(from: new DateOnly(2026, 1, 1)));

        Assert.Equal([("Bench press", 0), ("Road cycling", 1), ("Squat", 0)], weeks.Exercises.Select(e => (e.Name, e.Sessions)));
        Assert.Equal([("Bench press", 2), ("Road cycling", 1), ("Squat", 1)], year.Exercises.Select(e => (e.Name, e.Sessions)));
        Assert.Equal((Bench, Bench), (weeks.Selected, year.Selected));
    }

    [Fact]
    public async Task Without_any_log_there_is_nothing_to_pick()
    {
        var o = await Get();

        Assert.Empty(o.Exercises);
        Assert.Null(o.Selected);
        Assert.Null(o.Measure);
        Assert.Empty(o.Sessions);
    }
}
