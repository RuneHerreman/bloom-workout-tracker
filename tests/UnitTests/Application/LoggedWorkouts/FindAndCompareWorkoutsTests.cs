using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Reviews;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;
using UnitTests.Application.Users;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class FindAndCompareWorkoutsTests : ApplicationTestBase
{
    private static readonly Guid User = Guid.NewGuid();
    private static readonly Guid Squat = Guid.NewGuid();
    private static readonly Guid Bench = Guid.NewGuid();
    private static readonly Guid Run = Guid.NewGuid();
    private static readonly Guid Overhead = Guid.NewGuid();

    private static readonly ExerciseData[] Catalog =
    [
        new() { Id = Squat, Name = "Squat", Type = "Strength" },
        new() { Id = Bench, Name = "Bench Press", Type = "Strength" },
        new() { Id = Run, Name = "Running", Type = "Cardio" },
        new() { Id = Overhead, Name = "Overhead Press", Type = "Strength" },
    ];

    private static LoggedSetData Set(Guid exercise, int order, int reps, decimal kg) =>
        new() { Order = order, Type = ExerciseType.Strength, Reps = reps, Weight = new WeightData { Value = kg, Unit = WeightUnit.Kg } };

    private static LoggedExerciseData Lift(Guid exercise, int order, params (int Reps, decimal Kg)[] sets) =>
        new() { ExerciseId = exercise, Order = order, Sets = sets.Select((s, i) => Set(exercise, i, s.Reps, s.Kg)).ToList() };

    private static LoggedWorkoutData Workout(string name, int day, params LoggedExerciseData[] exercises) =>
        new() { Id = Guid.NewGuid(), UserId = User, Name = name, LoggedAt = new DateTime(2026, 11, day, 18, 0, 0, DateTimeKind.Utc), LoggedExercises = exercises.ToList() };

    private static LoggedWorkoutData Jog(string name, int day, decimal km) =>
        Workout(name, day, new LoggedExerciseData
        {
            ExerciseId = Run,
            Sets = [new LoggedSetData { Type = ExerciseType.Cardio, Distance = new DistanceData { Value = km, Unit = DistanceUnit.Km } }],
        });

    private Task<FindWorkoutByDescriptionOutput> Find(FindWorkoutByDescriptionInput input, params LoggedWorkoutData[] logs) =>
        new FindWorkoutByDescription(UnitOfWork, StubCurrentUser.With(User), new MockFindLoggedWorkoutsQuery(logs), new MockSearchExerciseCatalogQuery(Catalog)).Execute(input);

    [Fact]
    public async Task The_first_workout_with_a_set_that_heavy_comes_first()
    {
        var early = Workout("Leg day", 3, Lift(Squat, 0, (3, 140)));
        var late = Workout("Leg day", 20, Lift(Squat, 0, (1, 150)));
        var light = Workout("Leg day", 1, Lift(Squat, 0, (5, 100)));

        var found = await Find(new("leg day", "squat", 140), late, light, early);

        Assert.Equal([early.Id, late.Id], found.Matches.Select(m => m.Id));
        Assert.Contains("Squat 140 kg", found.Matches[0].Why);
        Assert.Empty(found.Nearest);
    }

    [Fact]
    public async Task A_distance_finds_the_run_within_a_tenth()
    {
        var ten = Jog("Morning jog", 5, 10.2m);
        var found = await Find(new(DistanceKm: 10), Jog("Short", 6, 5), ten);

        Assert.Equal(ten.Id, Assert.Single(found.Matches).Id);
    }

    [Fact]
    public async Task Nothing_matching_says_so_and_lists_the_nearest()
    {
        var close = Workout("Legs", 3, Lift(Squat, 0, (3, 130)));
        var far = Workout("Arms", 4, Lift(Bench, 0, (5, 60)));

        var found = await Find(new("legs", "squat", 140), far, close);

        Assert.Empty(found.Matches);
        Assert.Equal(close.Id, found.Nearest[0].Id);
        Assert.StartsWith("Nothing matches", found.Message);
    }

    [Fact]
    public async Task An_unclear_exercise_returns_candidates_and_searches_nothing()
    {
        var found = await Find(new(Exercise: "press"), Workout("Push", 2, Lift(Bench, 0, (5, 80))));

        Assert.Empty(found.Matches);
        Assert.Empty(found.Nearest);
        Assert.NotEmpty(found.Candidates);
    }

    [Fact]
    public async Task Saying_nothing_is_refused() =>
        await Assert.ThrowsAsync<BloomGeneralException>(() => Find(new()));

    private static Task<CompareWorkoutsOutput> Compare(Guid a, Guid b, params LoggedWorkoutData[] logs) =>
        new CompareWorkouts(StubCurrentUser.With(User), new MockFindLoggedWorkoutsQuery(logs), new MockSearchExerciseCatalogQuery(Catalog))
            .Execute(new CompareWorkoutsInput(a, b));

    [Fact]
    public async Task Two_workouts_come_side_by_side_per_exercise_with_the_change()
    {
        var one = Workout("Week 1", 1, Lift(Squat, 0, (5, 100), (5, 100)), Lift(Bench, 1, (5, 60)));
        var two = Workout("Week 2", 8, Lift(Squat, 0, (5, 110), (5, 110), (5, 110)));

        var compared = await Compare(one.Id, two.Id, one, two);

        var squat = compared.Exercises.Single(e => e.Name == "Squat");
        Assert.Equal(2, squat.First!.Sets);
        Assert.Equal(3, squat.Second!.Sets);
        Assert.Equal(110, squat.Second.TopSet!.WeightKg);
        Assert.Equal(1000, squat.First.VolumeKg);
        Assert.Equal(1650, squat.Second.VolumeKg);
        Assert.Equal(650, squat.VolumeChangeKg);
        Assert.True(squat.E1rmChangeKg > 0);
        var bench = compared.Exercises.Single(e => e.Name == "Bench Press");
        Assert.Null(bench.Second);
        Assert.Equal(-300, bench.VolumeChangeKg);
    }

    [Fact]
    public async Task Someone_elses_workout_is_not_found()
    {
        var mine = Workout("Mine", 1);
        var theirs = Workout("Theirs", 2) with { UserId = Guid.NewGuid() };

        await Assert.ThrowsAsync<LoggedWorkoutNotFoundException>(() => Compare(mine.Id, theirs.Id, mine, theirs));
    }

    private sealed class FixedSummary(Dictionary<DateOnly, decimal> volumeByStart) : IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput>
    {
        public Task<GetPeriodSummaryOutput> Execute(GetPeriodSummaryInput input, CancellationToken ct = default)
        {
            var volume = volumeByStart[input.From];
            var metrics = new PeriodMetrics(3, 3, 30, volume, [], new CardioSummary(0, 0, 0), new HealthSummary(null, null, null, null, null));
            return Task.FromResult(new GetPeriodSummaryOutput(input.From, input.To, 7, metrics, metrics, metrics, 0, [], null));
        }
    }

    [Fact]
    public async Task Two_periods_come_side_by_side_with_the_change()
    {
        var compare = new ComparePeriods(new FixedSummary(new() { [new(2026, 10, 1)] = 10000, [new(2026, 11, 1)] = 12500 }));

        var output = await compare.Execute(new ComparePeriodsInput(new(2026, 10, 1), new(2026, 10, 7), new(2026, 11, 1), new(2026, 11, 7)));

        var volume = output.Changes.Single(c => c.Name == "volumeKg");
        Assert.Equal(2500, volume.Change);
        Assert.Equal(25m, volume.ChangePct);
        Assert.Equal(10000, output.First.VolumeKg);
        Assert.Null(output.Changes.Single(c => c.Name == "cardioMinutes").ChangePct);
    }
}
