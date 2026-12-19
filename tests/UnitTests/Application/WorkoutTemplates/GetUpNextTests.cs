using Bloom.Application.Contracts;
using Bloom.Application.WorkoutTemplates;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Exercises;
using UnitTests.Application.LoggedWorkouts;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.WorkoutTemplates;

/// <summary>Up next (#300): the rotation, rested-at hours per muscle, and template muscles weighted by fractional sets.</summary>
public sealed class GetUpNextTests : ApplicationTestBase
{
    private static readonly DateTime Now = new(2026, 12, 19, 12, 0, 0, DateTimeKind.Utc);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private static readonly Guid Bench = Guid.NewGuid(), Dips = Guid.NewGuid(), Squat = Guid.NewGuid(), Curl = Guid.NewGuid(), Pushdown = Guid.NewGuid();

    private static readonly ExerciseData[] Exercises =
    [
        new() { Id = Bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new("Chest", true), new("Triceps"), new("Front delts")] },
        new() { Id = Dips, Name = "Dips", Type = "Strength", TargetMuscles = [new("Chest", true), new("Triceps")] },
        new() { Id = Squat, Name = "Squat", Type = "Strength", TargetMuscles = [new("Quads", true), new("Glutes")] },
        new() { Id = Curl, Name = "Curl", Type = "Strength", TargetMuscles = [new("Biceps", true)] },
        new() { Id = Pushdown, Name = "Pushdown", Type = "Strength", TargetMuscles = [new("Triceps", true)] },
    ];

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Now);
    }

    private static WorkoutTemplateData Template(string name, params (Guid Exercise, int Sets)[] exercises) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        TemplateExercises = [.. exercises.Select((e, i) => new TemplateExerciseData
        {
            ExerciseId = e.Exercise, Order = i,
            Sets = [.. Enumerable.Range(0, e.Sets).Select(o => new PlannedSetData { Type = ExerciseType.Strength, Order = o, Reps = 8 })],
        })],
    };

    /// <summary>A session <paramref name="hoursAgo"/> with <paramref name="sets"/> working sets of <paramref name="exercise"/> at RIR 2.</summary>
    private static IEnumerable<TrainingSetData> Session(double hoursAgo, Guid exercise, int sets)
    {
        var workout = Guid.NewGuid();
        return Enumerable.Range(0, sets).Select(_ => new TrainingSetData(
            workout, Now.AddHours(-hoursAgo), exercise, ExerciseType.Strength, null, 8, 2, new WeightData { Value = 80 }, null, null));
    }

    private async Task<UpNextData?> Next(IEnumerable<WorkoutTemplateData> templates, IEnumerable<TrainingSetData> sets, params LoggedWorkoutData[] workouts)
    {
        await UserRepository.Save(_user);
        var list = templates.Select(t => t with { UserId = _user.Id.Value }).ToList();
        var logged = workouts.Select(w => w with { UserId = _user.Id.Value });
        return (await new GetUpNext(UnitOfWork, StubCurrentUser.With(_user.Id), new MockFindWorkoutTemplatesQuery(list),
            new MockFindLoggedWorkoutsQuery(logged), new FakeTrainingSetsQuery(sets), new MockSearchExerciseCatalogQuery(Exercises), new Clock())
            .Execute(new GetUpNextInput())).Next;
    }

    private static LoggedWorkoutData Logged(string name, double hoursAgo) => new() { Id = Guid.NewGuid(), Name = name, LoggedAt = Now.AddHours(-hoursAgo) };

    [Fact]
    public async Task A_chest_template_30_h_after_a_chest_day_isnt_up_next()
    {
        var push = Template("Push", (Bench, 3), (Dips, 3));
        var legs = Template("Legs", (Squat, 4));

        var next = await Next([push, legs], Session(30, Bench, 3));

        Assert.Equal("Legs", next!.Name);
        Assert.True(next.Ready);
    }

    [Fact]
    public async Task Not_ready_it_says_when_chest_is_rested_18_h_from_now()
    {
        // Three sets at RIR 2: 48 h; 30 h have passed.
        var next = await Next([Template("Push", (Bench, 3), (Dips, 3))], Session(30, Bench, 3));

        Assert.False(next!.Ready);
        Assert.Equal(Now.AddHours(18), next.ReadyAt);
        var chest = next.Recovering[0];
        Assert.Equal("Chest", chest.Muscle);
        Assert.Equal(Now.AddHours(18), chest.RestedAt);
    }

    [Fact]
    public async Task Triceps_get_half_the_bench_sets_so_an_arm_day_isnt_held_back()
    {
        // Six bench sets 50 h ago: chest (6 sets) needs 54 h, triceps as a helper (3 fractional sets) 48 h and are rested.
        var push = Template("Push", (Bench, 3));
        var arms = Template("Arms", (Curl, 3), (Pushdown, 3));

        var next = await Next([push, arms], Session(50, Bench, 6), Logged("Push", 50), Logged("Arms", 100));

        Assert.Equal("Arms", next!.Name);
        Assert.True(next.Ready);
        Assert.Contains(next.Rested, m => m.Muscle == "Triceps");
    }

    [Fact]
    public async Task A_templates_helper_muscles_weigh_half_its_sets()
    {
        var next = await Next([Template("Push", (Bench, 4))], []);

        Assert.Equal([("Chest", 4d), ("Triceps", 2d), ("Front delts", 2d)], next!.Rested.Select(m => (m.Muscle, m.Sets)));
    }

    [Fact]
    public async Task Of_the_ready_templates_the_one_done_longest_ago_wins_found_by_name()
    {
        var legs = Template("Legs", (Squat, 3));
        var arms = Template("Arms", (Curl, 3));

        var next = await Next([legs, arms], [], Logged(" legs ", 24 * 6), Logged("Arms", 24 * 4));

        Assert.Equal("Legs", next!.Name);
        Assert.Equal(Now.AddDays(-6), next.LastDone);
    }

    [Fact]
    public async Task Templates_never_logged_come_after_the_ready_ones_you_rotate_through()
    {
        var next = await Next([Template("New", (Curl, 3)), Template("Legs", (Squat, 3))], [], Logged("Legs", 24 * 3));

        Assert.Equal("Legs", next!.Name);
    }

    [Fact]
    public async Task With_nothing_ready_the_most_rested_template_wins()
    {
        var sets = Session(10, Bench, 3).Concat(Session(40, Squat, 3));

        var next = await Next([Template("Push", (Bench, 3)), Template("Legs", (Squat, 3))], sets);

        Assert.Equal("Legs", next!.Name);
        Assert.False(next.Ready);
    }

    [Fact]
    public async Task Training_science_off_gives_nothing()
    {
        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = false });

        Assert.Null(await Next([Template("Legs", (Squat, 3))], []));
    }

    [Fact]
    public async Task Templates_without_exercises_give_nothing()
    {
        Assert.Null(await Next([Template("Empty")], []));
    }

    [Fact]
    public async Task Faster_recovery_shortens_the_wait()
    {
        _user.UpdatePreferences(new PreferenceChanges { RecoverySpeed = RecoverySpeed.Faster });

        var next = await Next([Template("Push", (Bench, 3))], Session(30, Bench, 3));

        // 48 h × 0.75 = 36 h: 6 h to go.
        Assert.Equal(Now.AddHours(6), next!.ReadyAt);
    }
}
