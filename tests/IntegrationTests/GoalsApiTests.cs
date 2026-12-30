using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Queries;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

namespace IntegrationTests;

/// <summary>Goals (#80): over HTTP, and the tables behind them.</summary>
[Collection(PostgresCollection.Name)]
public class GoalsApiTests(PostgresFixture db)
{
    private static string Day(int ahead) => DateOnly.FromDateTime(DateTime.UtcNow).AddDays(ahead).ToString("yyyy-MM-dd");

    [SkippableFact]
    public async Task A_lift_goal_goes_from_set_to_reached_and_survives_the_module_being_off()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var url = $"/api/goals?today={Day(0)}";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(url)).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        var made = await client.PostAsJsonAsync("/api/exercises", new { name = $"Squat {Guid.NewGuid():N}"[..20], description = "Test", type = "Strength", targetMuscles = new[] { "Quads" } });
        made.EnsureSuccessStatusCode();
        var catalog = await client.GetFromJsonAsync<JsonElement>("/api/exercises");
        var exercise = catalog.EnumerateArray().First(e => e.GetProperty("name").GetString()!.StartsWith("Squat ", StringComparison.Ordinal) && e.GetProperty("name").GetString()!.Length == 20)
            .GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.BadRequest, (await Post("", Body(140, Day(-1)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/goals?today={Day(9)}")).StatusCode);
        var id = (await (await Post("", Body(140, Day(180)))).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        await Log(130);
        var goal = await Goal();
        Assert.Equal(("Active", 130.0, false), (Text(goal, "status"), goal.GetProperty("progress").GetProperty("current").GetDouble(), goal.GetProperty("announce").GetBoolean()));

        await Log(140);
        goal = await Goal();
        Assert.Equal(("Achieved", Day(0), true), (Text(goal, "status"), Text(goal, "achievedOn"), goal.GetProperty("announce").GetBoolean()));
        (await Post($"/{id}/seen", new { })).EnsureSuccessStatusCode();
        Assert.False((await Goal()).GetProperty("announce").GetBoolean());

        await Module(false);
        Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>(url)).GetProperty("goals").ValueKind);
        Assert.Equal(HttpStatusCode.Conflict, (await Post("", Body(150, null))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Post($"/{id}/archive", new { })).StatusCode);
        await Module(true);
        Assert.Equal("Achieved", Text(await Goal(), "status"));

        (await Post($"/{id}/archive", new { })).EnsureSuccessStatusCode();
        Assert.Equal("Archived", Text(await Goal(), "status"));
        (await client.DeleteAsync($"/api/goals/{id}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/goals/{id}")).StatusCode);

        object Body(decimal target, string? deadline) => new { kind = "Lift", target, today = Day(0), deadline, exerciseId = exercise, reps = 1 };
        Task<HttpResponseMessage> Post(string path, object body) => client.PostAsJsonAsync($"/api/goals{path}", body);
        async Task<JsonElement> Goal() => (await client.GetFromJsonAsync<JsonElement>(url)).GetProperty("goals").EnumerateArray().Single(g => g.GetProperty("id").GetGuid() == id);
        static string Text(JsonElement e, string name) => e.GetProperty(name).GetString()!;
        async Task Module(bool on) => (await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { goals = on } })).EnsureSuccessStatusCode();
        async Task Log(decimal weight)
        {
            var res = await client.PostAsJsonAsync("/api/logs", new
            {
                name = "Legs",
                exercises = new[] { new { exerciseId = exercise, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 3, weight, weightUnit = "Kg" } } } },
            });
            Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        }
    }

    [SkippableFact]
    public async Task A_goal_reads_back_as_it_was_saved()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var goal = Goal.Create(user.Id, GoalTarget.Create(GoalKind.Lift, 142.5m, exercise.Id, 3), new DateOnly(2026, 12, 10), 120m, new DateOnly(2027, 6, 30));
        goal.SetReached(new DateOnly(2027, 1, 2));
        await TestData.Save(db, ctx => new GoalRepository(ctx).Save(goal));

        await using var read = db.NewDomainContext();
        var back = Assert.Single(await new GoalRepository(read).ForUser(user.Id));
        Assert.Equal((goal.Id, goal.Target, goal.StartDate, goal.StartValue, goal.Deadline, goal.AchievedOn),
            (back.Id, back.Target, back.StartDate, back.StartValue, back.Deadline, back.AchievedOn));
        Assert.Equal(goal.Target.ExerciseId, back.Target.ExerciseId);
    }

    [SkippableFact]
    public async Task Sets_are_picked_out_by_the_query()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var at = new DateTime(2026, 11, 1, 18, 0, 0, DateTimeKind.Utc);
        var workout = LoggedWorkout.Create(user.Id, "Mixed",
            [
                LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 225m, WeightUnit.Lbs, 1, SetMarker.WarmUp)]),
                LoggedExercise.Create(exercise.Id, 1, [LoggedSet.CreateCardio(0, new TimeSpan(0, 50, 30), 10.2m, DistanceUnit.Km), LoggedSet.CreateCardio(1, null, null, null)]),
            ], loggedAt: at);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var ctx = db.NewQueryContext();
        var sets = await new TrainingSetsQuery(ctx).Fetch(user.Id.Value, WorkoutKinds.Workout, at);
        Assert.Equal(3, sets.Count);
        Assert.All(sets, s => Assert.Equal((workout.Id.Value, at, exercise.Id.Value), (s.WorkoutId, s.LoggedAt, s.ExerciseId)));
        var lift = Assert.Single(sets, s => s.Type == ExerciseType.Strength);
        Assert.Equal((5, 1, SetMarker.WarmUp, 225m, WeightUnit.Lbs), (lift.Reps!.Value, lift.Rir!.Value, lift.Marker!.Value, lift.Weight!.Value, lift.Weight.Unit));
        var run = Assert.Single(sets, s => s.Distance is not null);
        Assert.Equal((10.2m, DistanceUnit.Km, new TimeSpan(0, 50, 30)), (run.Distance!.Value, run.Distance.Unit, run.Duration!.Value));
        Assert.Single(sets, s => s is { Weight: null, Distance: null, Duration: null });
        Assert.Empty(await new TrainingSetsQuery(ctx).Fetch(user.Id.Value, WorkoutKinds.Workout, at.AddSeconds(1)));
    }

    [SkippableFact]
    public async Task The_sets_are_read_once_per_scope()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var at = new DateTime(2026, 11, 1, 18, 0, 0, DateTimeKind.Utc);
        LoggedWorkout Session(DateTime when) => LoggedWorkout.Create(user.Id, "Lift",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1, null)])], loggedAt: when);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(Session(at)));

        await using var ctx = db.NewQueryContext();
        var query = new TrainingSetsQuery(ctx);
        var first = await query.Fetch(user.Id.Value, WorkoutKinds.Workout, null);
        await TestData.Save(db, c => new LoggedWorkoutRepository(c).Save(Session(at.AddDays(1))));

        // The Insights overview asks five times in one request: the same answer, without going back to the database.
        Assert.Same(first, await query.Fetch(user.Id.Value, WorkoutKinds.Workout, null));
        // The next request (a new scope) sees what was logged since.
        Assert.Equal(2, (await new TrainingSetsQuery(ctx).Fetch(user.Id.Value, WorkoutKinds.Workout, null)).Count);
    }
}
