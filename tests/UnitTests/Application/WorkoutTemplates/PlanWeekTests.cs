using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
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

/// <summary>Plan my week (#301): sessions still needed, on days whose template muscles are rested, readiness and the goal.</summary>
public sealed class PlanWeekTests : ApplicationTestBase
{
    /// <summary>Friday morning: Friday, Saturday and Sunday are left.</summary>
    private static readonly DateTime Now = new(2026, 12, 18, 9, 0, 0, DateTimeKind.Utc);
    private static readonly DateOnly Friday = DateOnly.FromDateTime(Now), Saturday = Friday.AddDays(1), Sunday = Friday.AddDays(2);

    private static readonly Guid Bench = Guid.NewGuid(), Squat = Guid.NewGuid();

    private static readonly ExerciseData[] Exercises =
    [
        new() { Id = Bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new("Chest", true), new("Triceps")] },
        new() { Id = Squat, Name = "Squat", Type = "Strength", TargetMuscles = [new("Quads", true), new("Glutes")] },
    ];

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Now);
    }

    private sealed class Readiness(bool low) : IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput>
    {
        public Task<GetSessionReadinessOutput> Execute(GetSessionReadinessInput input, CancellationToken ct = default) =>
            Task.FromResult(new GetSessionReadinessOutput(low, low ? ["Your HRV is below your normal."] : [], false));
    }

    private static WorkoutTemplateData Template(string name, Guid exercise, int sets = 3) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        TemplateExercises = [new TemplateExerciseData
        {
            ExerciseId = exercise, Order = 0,
            Sets = [.. Enumerable.Range(0, sets).Select(o => new PlannedSetData { Type = ExerciseType.Strength, Order = o, Reps = 8 })],
        }],
    };

    private static IEnumerable<TrainingSetData> Session(double hoursAgo, Guid exercise, int sets = 3)
    {
        var workout = Guid.NewGuid();
        return Enumerable.Range(0, sets).Select(_ => new TrainingSetData(
            workout, Now.AddHours(-hoursAgo), exercise, ExerciseType.Strength, null, 8, 2, new WeightData { Value = 80 }, null, null));
    }

    private static LoggedWorkoutData Logged(string name, double hoursAgo) => new() { Id = Guid.NewGuid(), Name = name, LoggedAt = Now.AddHours(-hoursAgo) };

    private async Task<WeekPlanData?> Plan(
        User user, IEnumerable<WorkoutTemplateData> templates, IEnumerable<TrainingSetData> sets, bool low = false, params LoggedWorkoutData[] workouts)
    {
        await UserRepository.Save(user);
        var list = templates.Select(t => t with { UserId = user.Id.Value }).ToList();
        var logged = workouts.Select(w => w with { UserId = user.Id.Value });
        return (await new PlanWeek(UnitOfWork, StubCurrentUser.With(user.Id), new MockFindWorkoutTemplatesQuery(list),
            new MockFindLoggedWorkoutsQuery(logged), new FakeTrainingSetsQuery(sets), new MockSearchExerciseCatalogQuery(Exercises),
            new Readiness(low), new Clock()).Execute(new PlanWeekInput(Friday))).Plan;
    }

    private static User Aiming(int days) =>
        User.Create($"{Guid.NewGuid():N}@example.com", $"u{Guid.NewGuid():N}"[..12], "hash", "Alice", "Smith", 80m, 180, days, new DateOnly(1990, 1, 1));

    [Fact]
    public async Task One_session_needed_and_three_days_left_gets_the_first_day_its_muscles_are_rested()
    {
        // Monday and Thursday trained; chest from Thursday's bench (30 h ago, 48 h) is rested on Saturday, not on Friday.
        var plan = await Plan(Aiming(3), [Template("Push", Bench)], Session(30, Bench), false, Logged("Legs", 96), Logged("Push", 30));

        Assert.Equal(1, plan!.SessionsNeeded);
        Assert.Equal(3, plan.DaysLeft);
        Assert.True(plan.Reachable);
        var session = Assert.Single(plan.Sessions);
        Assert.Equal(Saturday, session.Day);
        Assert.Equal("Push", session.Name);
        Assert.True(session.Ready);
    }

    [Fact]
    public async Task Of_the_rested_templates_it_takes_the_one_the_rotation_gives()
    {
        var plan = await Plan(Aiming(3), [Template("Push", Bench), Template("Legs", Squat)], Session(30, Bench), false,
            Logged("Legs", 96), Logged("Push", 30));

        var session = Assert.Single(plan!.Sessions);
        Assert.Equal(Friday, session.Day);
        Assert.Equal("Legs", session.Name);
    }

    [Fact]
    public async Task Low_readiness_tomorrow_moves_the_session_to_the_day_after()
    {
        // Trained Monday and today, so tomorrow is the first day; one session needed with Saturday and Sunday left.
        var plan = await Plan(Aiming(3), [Template("Push", Bench)], [], true, Logged("Legs", 96), Logged("Legs", 1));

        var session = Assert.Single(plan!.Sessions);
        Assert.Equal(Sunday, session.Day);
        Assert.True(session.MovedForReadiness);
        Assert.True(plan.LowReadiness);
        Assert.Contains("Readiness is low", plan.Summary);
    }

    [Fact]
    public async Task Low_readiness_stays_put_when_the_week_has_no_day_to_spare()
    {
        var plan = await Plan(Aiming(4), [Template("Push", Bench), Template("Legs", Squat)], [], true, Logged("Legs", 96), Logged("Legs", 1));

        Assert.Equal([Saturday, Sunday], plan!.Sessions.Select(s => s.Day));
        Assert.False(plan.Sessions[0].MovedForReadiness);
    }

    [Fact]
    public async Task A_goal_that_cant_be_reached_any_more_says_so_plainly()
    {
        var plan = await Plan(Aiming(5), [Template("Push", Bench)], []);

        Assert.False(plan!.Reachable);
        Assert.Equal(5, plan.SessionsNeeded);
        Assert.Equal(3, plan.DaysLeft);
        Assert.StartsWith("Your goal of 5 days can't be reached this week any more", plan.Summary);
        Assert.Single(plan.Sessions);
    }

    [Fact]
    public async Task Without_a_weekly_goal_only_the_next_session_is_suggested()
    {
        var plan = await Plan(Aiming(0), [Template("Push", Bench)], [], false, Logged("Legs", 1));

        Assert.Null(plan!.Goal);
        Assert.Null(plan.SessionsNeeded);
        Assert.Null(plan.Reachable);
        Assert.Equal(Saturday, Assert.Single(plan.Sessions).Day);
        Assert.StartsWith("No weekly goal", plan.Summary);
    }

    [Fact]
    public async Task With_goals_off_the_goal_is_left_out_and_only_the_next_session_comes()
    {
        var user = Aiming(5);
        user.UpdatePreferences(new PreferenceChanges { GoalsModule = false });

        var plan = await Plan(user, [Template("Push", Bench)], []);

        Assert.Null(plan!.Goal);
        Assert.Single(plan.Sessions);
    }

    [Fact]
    public async Task Two_sessions_of_one_template_are_spaced_so_its_muscles_are_rested_again()
    {
        // Friday noon, then 48 h for chest: Sunday noon.
        var plan = await Plan(Aiming(3), [Template("Push", Bench)], [], false, Logged("Legs", 96));

        Assert.Equal([Friday, Sunday], plan!.Sessions.Select(s => s.Day));
        Assert.All(plan.Sessions, s => Assert.True(s.Ready));
    }

    [Fact]
    public async Task Training_science_off_gives_nothing()
    {
        var user = Aiming(3);
        user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = false });

        Assert.Null(await Plan(user, [Template("Push", Bench)], []));
    }
}
