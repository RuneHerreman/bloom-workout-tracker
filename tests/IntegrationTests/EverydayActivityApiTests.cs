using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.ActivitySources.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Queries;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>Everyday activity (#392): stored, asked for by kind, and left out of everything that counts workouts.</summary>
[Collection(PostgresCollection.Name)]
public class EverydayActivityApiTests(PostgresFixture db)
{
    private static async Task<JsonElement> Json(HttpClient client, string url) => await client.GetFromJsonAsync<JsonElement>(url);

    private static async Task<Guid> UserId(HttpClient client) => (await Json(client, "/api/users/me")).GetProperty("id").GetGuid();

    private static async Task<Guid> Exercise(HttpClient client, string name) =>
        (await Json(client, "/api/exercises")).EnumerateArray().First(e => e.GetProperty("name").GetString()!.Contains(name, StringComparison.Ordinal)).GetProperty("id").GetGuid();

    private static object Run(Guid exercise, double km, int minutes) =>
        new { exerciseId = exercise, order = 0, sets = new[] { new { type = "Cardio", order = 0, duration = TimeSpan.FromMinutes(minutes), distance = km, distanceUnit = "Km" } } };

    private static object Lift(Guid exercise, decimal kg) =>
        new { exerciseId = exercise, order = 1, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = kg, weightUnit = "Kg" } } };

    private static async Task<Guid> Log(HttpClient client, string name, DateTime at, object[] exercises, string? kind = null)
    {
        var body = new Dictionary<string, object?> { ["name"] = name, ["loggedAt"] = at, ["exercises"] = exercises };
        if (kind is not null) body["kind"] = kind;
        var created = await client.PostAsJsonAsync("/api/logs", body);
        Assert.True(created.IsSuccessStatusCode, await created.Content.ReadAsStringAsync());
        return (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
    }

    private static async Task<string[]> Names(HttpClient client, string query = "") =>
        [.. (await Json(client, $"/api/logs{query}")).EnumerateArray().Select(l => l.GetProperty("name").GetString()!).Order()];

    [SkippableFact]
    public async Task The_list_holds_workouts_unless_another_kind_is_asked_for()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var at = DateTime.UtcNow.AddDays(-1);
        await Log(client, "Run", at, []);
        var ride = await Log(client, "To school", at, [], "Everyday");

        Assert.Equal(["Run"], await Names(client));
        Assert.Equal(["Run"], await Names(client, "?kind=Workout"));
        Assert.Equal(["To school"], await Names(client, "?kind=Everyday&tracks=false"));
        Assert.Equal(["Run", "To school"], await Names(client, "?kind=All"));
        foreach (var wrong in new[] { "Sometimes", "7", "-1" })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/logs?kind={wrong}")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync($"/api/activity-inbox/{Guid.NewGuid()}/accept?kind={wrong}", null)).StatusCode);
        }
        Assert.Equal("Everyday", (await Json(client, $"/api/logs/{ride}")).GetProperty("kind").GetString());
    }

    [SkippableFact]
    public async Task The_kind_is_switched_on_its_own_and_kept_by_an_edit_that_leaves_it_out()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var at = DateTime.UtcNow.AddDays(-1);
        var id = await Log(client, "Ride", at, []);
        async Task<string> Kind() => (await Json(client, $"/api/logs/{id}")).GetProperty("kind").GetString()!;
        Assert.Equal("Workout", await Kind());

        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync($"/api/logs/{id}/kind", new { kind = "Everyday" })).StatusCode);
        Assert.Equal("Everyday", await Kind());
        (await client.PutAsJsonAsync($"/api/logs/{id}", new { name = "Ride", loggedAt = at, exercises = Array.Empty<object>() })).EnsureSuccessStatusCode();
        Assert.Equal("Everyday", await Kind());
        (await client.PutAsJsonAsync($"/api/logs/{id}", new { name = "Ride", loggedAt = at, exercises = Array.Empty<object>(), kind = "Workout" })).EnsureSuccessStatusCode();
        Assert.Equal("Workout", await Kind());

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/logs/{id}/kind", new { })).StatusCode);
        object[] wrong = [7, 1, "7", "Sometimes"];
        foreach (var kind in wrong)
        {
            var log = new { name = "Ride", loggedAt = at, exercises = Array.Empty<object>(), kind };
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/logs/{id}/kind", new { kind })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync($"/api/logs/{id}", log)).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/logs", log)).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/logs/import", new { workouts = new[] { log } })).StatusCode);
        }
        Assert.Equal("Workout", await Kind());
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync($"/api/logs/{Guid.NewGuid()}/kind", new { kind = "Everyday" })).StatusCode);
    }

    [SkippableFact]
    public async Task An_import_stores_the_kind_as_given()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var at = DateTime.UtcNow.AddDays(-3);
        var run = await Exercise(client, "Outdoor Run");

        var imported = await client.PostAsJsonAsync("/api/logs/import", new
        {
            workouts = new object[]
            {
                new { name = "Old run", loggedAt = at, exercises = new[] { Run(run, 5, 30) } },
                new { name = "Old walk", loggedAt = at.AddDays(1), exercises = new[] { Run(run, 2, 25) }, kind = "Everyday" },
            },
        });

        Assert.True(imported.IsSuccessStatusCode, await imported.Content.ReadAsStringAsync());
        Assert.Equal(["Old run"], await Names(client));
        Assert.Equal(["Old walk"], await Names(client, "?kind=Everyday"));
    }

    [SkippableFact]
    public async Task An_exercises_series_keeps_training_and_everyday_apart()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var run = await Exercise(client, "Outdoor Run");
        var now = DateTime.UtcNow;
        await Log(client, "Training", now.AddMinutes(-2), [Run(run, 10, 50)]);
        await Log(client, "To the shop", now.AddMinutes(-1), [Run(run, 2, 14)], "Everyday");
        var url = $"/api/insights/exercises?exerciseId={run}&to={DateOnly.FromDateTime(now):yyyy-MM-dd}";

        var series = await Json(client, url);
        var last = series.GetProperty("points").EnumerateArray().Last();

        Assert.True(series.GetProperty("hasEveryday").GetBoolean());
        Assert.Equal("Cardio", series.GetProperty("measure").GetString());
        Assert.Equal([12m, 10m, 2m], new[] { "all", "training", "everyday" }.Select(part => last.GetProperty(part).GetProperty("distanceKm").GetDecimal()));
        Assert.Empty((await Json(client, $"/api/insights/exercises?total=Strength&to={DateOnly.FromDateTime(now):yyyy-MM-dd}")).GetProperty("sessions").EnumerateArray());
    }

    [SkippableFact]
    public async Task Everyday_activity_changes_nothing_that_counts_workouts()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var userId = await UserId(client);
        var run = await Exercise(client, "Outdoor Run");
        var lift = await Exercise(client, "Squat");
        var squat = (await Json(client, "/api/exercises")).EnumerateArray().Single(e => e.GetProperty("id").GetGuid() == lift).GetProperty("name").GetString()!;
        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        var ride = now.AddMinutes(-1); // today, so always in this week
        var from = today.AddDays(-60);
        for (var i = 0; i < 20; i++)
        {
            var at = now.AddDays(-3 - 4 * i);
            // One peak over the age's max: it counts once a second activity confirms it.
            await Track(await Log(client, $"Training {i}", at, [Run(run, 5, 30), Lift(lift, 100 - i)]), at, 1500, maxHr: i == 0 ? 195 : 175);
        }

        var template = await client.PostAsJsonAsync("/api/templates", new
        {
            name = "To work",
            exercises = new[] { new { exerciseId = lift, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 80, weightUnit = "Kg" } } } },
        });
        Assert.True(template.IsSuccessStatusCode, await template.Content.ReadAsStringAsync());

        (await client.PostAsJsonAsync("/api/goals", new { kind = "Frequency", target = 5, today = today.ToString("yyyy-MM-dd"), periods = 1 })).EnsureSuccessStatusCode();
        using var assistant = await WithToken(factory, client, "read");

        // "tool:" is asked through the assistant: there is no page of its own for it.
        string[] urls =
        [
            $"/api/routes/polylines?to={today:yyyy-MM-dd}", $"/api/goals?today={today:yyyy-MM-dd}", "/api/users/me/heart-rate-zones", "tool:get_exercise_history", "tool:plan_week",
            "/api/logs", "/api/logs/pr", "/api/logs/volume",
            $"/api/review/period?from={from:yyyy-MM-dd}&to={today:yyyy-MM-dd}", $"/api/review/year/{ride.Year}",
            $"/api/insights/training?from={from:yyyy-MM-dd}&to={today:yyyy-MM-dd}", $"/api/insights/lifts?from={from:yyyy-MM-dd}&to={today:yyyy-MM-dd}",
            $"/api/insights/muscles?from={from:yyyy-MM-dd}&to={today:yyyy-MM-dd}", $"/api/insights/cardio?from={from:yyyy-MM-dd}&to={today:yyyy-MM-dd}",
            $"/api/insights/vo2-max-estimate?today={today:yyyy-MM-dd}", $"/api/insights/overview?today={today:yyyy-MM-dd}",
            $"/api/predictions/races?today={today:yyyy-MM-dd}", $"/api/predictions/critical-speed?today={today:yyyy-MM-dd}", $"/api/predictions/lifts/{lift}?today={today:yyyy-MM-dd}",
            $"/api/leaderboard?year={ride.Year}&month={ride.Month}", "/api/routes/best-efforts", "/api/templates/up-next",
        ];
        var before = await Read();
        await Track(await Log(client, "To work", ride, [Run(run, 12, 30), Lift(lift, 200)], "Everyday"), ride, 900, maxHr: 196);
        var after = await Read();
        foreach (var url in urls) Assert.True(before[url] == after[url], $"{url} changed:\n{before[url]}\n{after[url]}");

        // The same log as a workout does change them: the comparison above would notice.
        var id = (await Json(client, "/api/logs?kind=Everyday")).EnumerateArray().Single().GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/logs/{id}/kind", new { kind = "Workout" })).EnsureSuccessStatusCode();
        var counted = await Read();
        string[] blind = [.. urls.Where(u => before[u] == counted[u])];
        Assert.True(blind.Length == 0, $"Not noticed: {string.Join(", ", blind)}");

        async Task<Dictionary<string, string>> Read()
        {
            var read = new Dictionary<string, string>();
            foreach (var url in urls)
            {
                if (url.StartsWith("tool:", StringComparison.Ordinal))
                {
                    var name = url["tool:".Length..];
                    object arguments = name == "plan_week" ? new { } : new { exercise = squat };
                    var result = await Call(assistant, "tools/call", new { name, arguments });
                    Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
                    // After noon the plan counts rest from this very second: the day it's rested is what matters here.
                    read[url] = Regex.Replace(result.GetProperty("content")[0].GetProperty("text").GetString()!, "(\"readyAt\":\"[0-9-]+)T[^\"]+", "$1");
                    continue;
                }
                var response = await client.GetAsync(url);
                var text = await response.Content.ReadAsStringAsync();
                Assert.True(response.IsSuccessStatusCode, $"{url}: {response.StatusCode} {text}");
                read[url] = text;
            }
            return read;
        }

        // A processed route whose 5 km took this long.
        async Task Track(Guid workout, DateTime at, double seconds, int maxHr)
        {
            var route = ActivityRoute.CreateProcessed(new UserId(userId), new LoggedWorkoutId(workout), "Outdoor Run", at, "hash", DateTime.UtcNow,
                RouteStats.Create(5000, seconds, seconds, null, null, 150, maxHr, null, null), "poly",
                RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
            route.SetBestEfforts(RouteBestEffortsOf(seconds));
            await using var ctx = ApiContext();
            await new ActivityRouteRepository(ctx).Save(route);
            await ctx.SaveChangesAsync();
        }
    }

    [SkippableFact]
    public async Task Load_goals_and_calories_follow_a_switch_both_ways()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        (await client.PutAsJsonAsync("/api/users/me/sex", new { sex = "Male" })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "HeartRateReserve", maxHr = 190, restingHr = 50 })).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/goals", new { kind = "Distance", target = 100, today = $"{today:yyyy-MM-dd}", periods = 1 })).EnsureSuccessStatusCode();
        var nothing = await Figures();
        var ride = await Log(client, "Ride", now.AddMinutes(-1), [Run(await Exercise(client, "Road Cycling"), 4, 15)]);
        await using (var ctx = ApiContext())
        {
            var log = (await new LoggedWorkoutRepository(ctx).ById(new LoggedWorkoutId(ride))).Value;
            log.AttachActivity(WorkoutActivity.Create("strava", "1", now.AddMinutes(-16), 900, 120, 90));
            await new LoggedWorkoutRepository(ctx).Save(log);
            await ctx.SaveChangesAsync();
        }

        var workout = await Figures();
        await Switch("Everyday");
        var everyday = await Figures();
        await Switch("Workout");

        // An unrated workout waits for its rating; an everyday ride gets its load from the heart rate (moderate: 15 minutes x 3).
        Assert.Equal((null, 1, 0), (workout.Load, workout.Missing, workout.Estimated));
        Assert.Equal((45, 0, 45), (everyday.Load, everyday.Missing, everyday.Estimated));
        // Kilometres and calories count either way.
        Assert.Equal((0, 4, 4), (nothing.Km, workout.Km, everyday.Km));
        Assert.True(workout.Burn > nothing.Burn);
        Assert.Equal(workout.Burn, everyday.Burn);
        Assert.Equal(workout, await Figures());

        async Task Switch(string kind) => (await client.PutAsJsonAsync($"/api/logs/{ride}/kind", new { kind })).EnsureSuccessStatusCode();
        async Task<(double? Load, int Missing, double Estimated, decimal Km, int Burn)> Figures()
        {
            var day = (await Json(client, $"/api/training-load?from={today.AddDays(-7):yyyy-MM-dd}&to={today:yyyy-MM-dd}")).GetProperty("load") is { ValueKind: JsonValueKind.Object } load
                ? load.GetProperty("days").EnumerateArray().Last() : (JsonElement?)null;
            var goal = (await Json(client, $"/api/goals?today={today:yyyy-MM-dd}")).GetProperty("goals").EnumerateArray().Single();
            var balance = (await Json(client, $"/api/food/energy-balance?today={today:yyyy-MM-dd}")).GetProperty("balance");
            var burned = balance.GetProperty("weeks").EnumerateArray().Single().GetProperty("days").EnumerateArray().Single(d => d.GetProperty("inProgress").GetBoolean());
            return (day?.GetProperty("load") is { ValueKind: JsonValueKind.Number } l ? l.GetDouble() : null, day?.GetProperty("missing").GetInt32() ?? 0,
                day?.GetProperty("estimatedLoad").GetDouble() ?? 0, goal.GetProperty("progress").GetProperty("current").GetDecimal(), burned.GetProperty("burnKcal").GetInt32());
        }
    }

    private static BestEfforts RouteBestEffortsOf(double seconds) => BestEfforts.Create(1, "Running", [BestEffort.Create("5k", 0, 1, 0, 0, 5000, seconds, 5000 / seconds, null)]);

    /// <summary>The API's own database, not the one the repository tests share.</summary>
    private DomainDbContext ApiContext() => db.NewDomainContextOn(BloomApiFactory.Database);

    [SkippableFact]
    public async Task Rules_and_the_suggestion_go_over_http()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        var userId = new UserId(await UserId(client));
        // The API's own context: it encrypts the tokens so the API can read them back.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
            foreach (var source in new[] { "strava", "google-health" })
                await new ActivitySourceConnectionRepository(ctx).Save(ActivitySourceConnection.Create(userId, source, Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete"));
            for (var i = 0; i < 4; i++)
            {
                var start = DateTime.UtcNow.AddDays(-10 + i);
                await new InboxActivityRepository(ctx).Save(InboxActivity.Create(userId, "google-health", $"ride-{i}", "Ride", "Road Cycling", "cycling", start, 11 * 60 + i, 11 * 60, 3000, 110, 60));
            }
            await ctx.SaveChangesAsync();
        }

        foreach (var (rules, status) in new[] { ("/api/strava/inbox-rules", "/api/strava/status"), ("/api/google-health/exercise-rules", "/api/google-health/status") })
        {
            Assert.Equal(0, (await Json(client, status)).GetProperty("everydayRules").GetArrayLength());
            await Put(rules, new { mode = "Inbox", minMinutes = 20, categories = Array.Empty<string>(), everydayRules = new[] { new { category = "walking", maxMinutes = 45 } } });
            await Put(rules, new { mode = "Inbox", minMinutes = 25, categories = Array.Empty<string>() });
            var rule = (await Json(client, status)).GetProperty("everydayRules").EnumerateArray().Single();
            Assert.Equal(("walking", 45), (rule.GetProperty("category").GetString(), rule.GetProperty("maxMinutes").GetInt32()));
            await Put(rules, new { mode = "Inbox", minMinutes = 25, categories = Array.Empty<string>(), everydayRules = Array.Empty<object>() });
            Assert.Equal(0, (await Json(client, status)).GetProperty("everydayRules").GetArrayLength());
            foreach (var category in new[] { "skating", " ", null })
                Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(rules,
                    new { mode = "Inbox", minMinutes = 20, categories = Array.Empty<string>(), everydayRules = new[] { new { category, maxMinutes = 45 } } })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(rules, new { mode = "Inbox", minMinutes = 20, categories = new string?[] { null } })).StatusCode);
        }

        const string Suggestion = "/api/activity-inbox/everyday-suggestion";
        Assert.Equal(JsonValueKind.Null, (await Json(client, Suggestion)).GetProperty("suggestion").ValueKind);
        var items = (await Json(client, "/api/activity-inbox")).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetGuid()).ToList();
        (await client.PostAsync($"/api/activity-inbox/{items[0]}/accept", null)).EnsureSuccessStatusCode();
        foreach (var id in items.Skip(1)) (await client.PostAsync($"/api/activity-inbox/{id}/accept?kind=Everyday", null)).EnsureSuccessStatusCode();
        Assert.Single(await Names(client));
        var suggestion = (await Json(client, Suggestion)).GetProperty("suggestion");
        Assert.Equal(("google-health", "cycling", 15, 3), (suggestion.GetProperty("source").GetString(), suggestion.GetProperty("category").GetString(),
            suggestion.GetProperty("maxMinutes").GetInt32(), suggestion.GetProperty("count").GetInt32()));

        foreach (var category in new[] { "skating", " ", null })
            Assert.Equal(HttpStatusCode.BadRequest,
                (await client.PostAsJsonAsync(Suggestion, new { source = "google-health", category, maxMinutes = 15, accept = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.PostAsJsonAsync(Suggestion, new { source = "google-health", category = "cycling", maxMinutes = 15, accept = true })).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(client, Suggestion)).GetProperty("suggestion").ValueKind);
        Assert.Equal("cycling", (await Json(client, "/api/google-health/status")).GetProperty("everydayRules")[0].GetProperty("category").GetString());

        async Task Put(string url, object body)
        {
            var response = await client.PutAsJsonAsync(url, body);
            Assert.True(response.IsSuccessStatusCode, $"{url}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        }
    }

    [SkippableFact]
    public async Task The_module_is_on_by_default_and_can_be_turned_off()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedUpFresh(factory);
        async Task<bool> On() => (await Json(client, "/api/users/me/preferences")).GetProperty("modules").GetProperty("everydayActivity").GetBoolean();
        Assert.True(await On());
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { everydayActivity = false } })).EnsureSuccessStatusCode();
        Assert.False(await On());
    }

    [SkippableFact]
    public async Task The_assistant_sees_the_kind_and_leaves_everyday_out_unless_asked()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var client = await WithToken(factory, session, "read", "write");
        async Task<JsonElement> Tool(string name, object arguments)
        {
            var result = await Call(client, "tools/call", new { name, arguments });
            Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
            return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
        }
        object[] squats = [new { exercise = "Back Squat", sets = new[] { new { reps = 5, weight = 60 } } }];
        await Tool("log_workout", new { name = "Legs", exercises = squats });
        var id = (await Tool("log_workout", new { name = "Moving boxes", exercises = squats, kind = "everyday" })).GetProperty("workoutId").GetGuid();

        Assert.DoesNotContain("Moving boxes", (await Tool("list_workouts", new { })).ToString());
        Assert.Contains("Moving boxes", (await Tool("list_workouts", new { kind = "All" })).ToString());
        Assert.DoesNotContain("Legs", (await Tool("list_workouts", new { kind = "Everyday" })).ToString());
        Assert.DoesNotContain("Moving boxes", (await Tool("find_workout", new { exercise = "back squat" })).ToString());
        Assert.Contains("Moving boxes", (await Tool("find_workout", new { exercise = "back squat", kind = "All" })).ToString());
        Assert.Equal("Everyday", (await Tool("get_workout", new { id })).GetProperty("kind").GetString());
        Assert.Equal("Workout", (await Tool("edit_workout", new { workoutId = id, kind = "Workout" })).GetProperty("kind").GetString());

        foreach (var kind in new[] { "2", "7" })
        {
            object[] calls =
            [
                new { name = "list_workouts", arguments = new { kind } }, new { name = "find_workout", arguments = new { exercise = "back squat", kind } },
                new { name = "log_workout", arguments = new { name = "Legs", exercises = squats, kind } }, new { name = "edit_workout", arguments = new { workoutId = id, kind } },
                new { name = "accept_inbox_activity", arguments = new { activityId = Guid.NewGuid(), kind } },
            ];
            foreach (var call in calls)
            {
                var refused = (await Call(client, "tools/call", call)).ToString();
                Assert.Contains("\"isError\":true", refused);
                Assert.Contains("Everyday", refused); // it names the kinds there are
            }
        }
    }

    [SkippableFact]
    public async Task Kind_and_rules_are_saved_and_both_sides_read_them()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var at = new DateTime(2026, 11, 3, 7, 0, 0, DateTimeKind.Utc);
        LoggedWorkout Log(WorkoutKind kind, int hours) => LoggedWorkout.Create(user.Id, kind.ToString(),
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(15), 4m, DistanceUnit.Km)])], loggedAt: at.AddHours(hours), externalId: kind == WorkoutKind.Everyday ? "strava:1" : null, kind: kind);
        var training = Log(WorkoutKind.Workout, 0);
        var ride = Log(WorkoutKind.Everyday, 1);
        ride.AttachActivity(WorkoutActivity.Create("strava", "1", at, 900, 118, 80));
        var connection = ActivitySourceConnection.Create(user.Id, "strava", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        connection.SetEverydayRules([EverydayRule.Create("cycling", 20)]);
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(training);
            await new LoggedWorkoutRepository(ctx).Save(ride);
            await new ActivitySourceConnectionRepository(ctx).Save(connection);
        });

        // A change of the rules on a tracked connection is noticed.
        await TestData.Save(db, async ctx =>
        {
            var tracked = Assert.Single(await new ActivitySourceConnectionRepository(ctx).OfUser(user.Id));
            Assert.Equal([EverydayRule.Create("cycling", 20)], tracked.EverydayRules);
            tracked.AnswerEverydaySuggestion(EverydayRule.Create("walking", 30), accept: true);
            tracked.AnswerEverydaySuggestion(EverydayRule.Create("running", 30), accept: false);
        });

        await using var domain = db.NewDomainContext();
        var read = Assert.Single(await new ActivitySourceConnectionRepository(domain).OfUser(user.Id));
        Assert.Equal([EverydayRule.Create("cycling", 20), EverydayRule.Create("walking", 30)], read.EverydayRules);
        Assert.False(read.CanSuggestEveryday("running"));
        var logs = new LoggedWorkoutRepository(domain);
        Assert.Equal(WorkoutKind.Everyday, (await logs.ById(ride.Id)).Value.Kind);
        Assert.Equal((1, 1, 2), (await logs.CountBetween(user.Id, WorkoutKinds.Workout, at, at.AddDays(1)),
            await logs.CountBetween(user.Id, WorkoutKinds.Everyday, at, at.AddDays(1)), await logs.CountBetween(user.Id, WorkoutKinds.All, at, at.AddDays(1))));
        Assert.Empty(await logs.WithExternalId(user.Id, WorkoutKinds.Workout));
        Assert.Equal([new ExternalLogBrief(ride.Id.Value, "strava:1", ride.LoggedAt, 900)], await logs.WithExternalId(user.Id, WorkoutKinds.Everyday));
        Assert.Equal("Everyday", Assert.Single(await logs.LoggedBetween(user.Id, WorkoutKinds.Everyday, at, at.AddDays(1))).Name);

        await using var query = db.NewQueryContext();
        var id = user.Id.Value;
        foreach (var (kinds, expected) in new[] { (WorkoutKinds.Workout, new[] { training.Id.Value }), (WorkoutKinds.Everyday, [ride.Id.Value]), (WorkoutKinds.All, [ride.Id.Value, training.Id.Value]) })
        {
            Assert.Equal(expected, (await new FindLoggedWorkoutsQuery(query).Fetch(kinds, w => w.UserId == id)).Select(w => w.Id));
            Assert.Equal(expected.Order(), (await new FindLoggedWorkoutsQuery(query).FetchWithTracks(kinds, w => w.UserId == id)).Select(w => w.Id).Order());
            Assert.Equal(expected.Length, (await new FindLoggedWorkoutsQuery(query).FetchWhen(id, kinds)).Count);
            Assert.Equal(expected.Order(), (await new TrainingSetsQuery(query).Fetch(id, kinds, null)).Select(s => s.WorkoutId).Order());
            Assert.Equal(expected.Order(), (await new TrainingHistoryQuery(query).Fetch(id, kinds, at.AddDays(1))).Workouts.Select(s => s.Id).Order());
            Assert.Equal(expected.Order(), (await new EnergyWorkoutsQuery(query).Fetch(id, kinds, at, at.AddDays(1))).Select(s => s.WorkoutId).Order());
        }
        // One query object asked for two kinds in a row doesn't answer the second from the first.
        var sets = new TrainingSetsQuery(query);
        Assert.Equal((1, 2), ((await sets.Fetch(id, WorkoutKinds.Workout, null)).Count, (await sets.Fetch(id, WorkoutKinds.All, null)).Count));
        var history = new TrainingHistoryQuery(query);
        Assert.Equal((1, 2), ((await history.Fetch(id, WorkoutKinds.Workout, at.AddDays(1))).Workouts.Count, (await history.Fetch(id, WorkoutKinds.All, at.AddDays(1))).Workouts.Count));
        var session = Assert.Single(await new TrainingSessionsQuery(query).Fetch(id, WorkoutKinds.Everyday, at.AddDays(1)));
        Assert.Equal((WorkoutKind.Everyday, 118, 900), (session.Kind, session.AvgHeartRate, session.RecordedSeconds));
        Assert.Null((await new TrainingSessionsQuery(query).Fetch(id, WorkoutKinds.Workout, at.AddDays(1))).Single().AvgHeartRate);
    }

    [SkippableFact]
    public async Task Logs_and_connections_from_before_are_workouts_without_rules()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"everyday_{Guid.NewGuid():N}");
        var migrator = ctx.GetService<IMigrator>();
        await migrator.MigrateAsync();
        var user = TestData.NewUser();
        var log = LoggedWorkout.Create(user.Id, "Old run", [], kind: WorkoutKind.Everyday);
        var connection = ActivitySourceConnection.Create(user.Id, "strava", "42", "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        await new UserRepository(ctx).Save(user);
        await new LoggedWorkoutRepository(ctx).Save(log);
        await new ActivitySourceConnectionRepository(ctx).Save(connection);
        await ctx.SaveChangesAsync();

        // Back to the schema without the columns and forward again: what existing rows go through.
        var all = ctx.Database.GetMigrations().ToList();
        await migrator.MigrateAsync(all[all.FindIndex(m => m.EndsWith("_EverydayActivity", StringComparison.Ordinal)) - 1]);
        await migrator.MigrateAsync();

        ctx.ChangeTracker.Clear();
        Assert.Equal(WorkoutKind.Workout, (await new LoggedWorkoutRepository(ctx).ById(log.Id)).Value.Kind);
        var old = (await new ActivitySourceConnectionRepository(ctx).ById(connection.Id)).Value;
        Assert.Empty(old.EverydayRules);
        Assert.True(old.CanSuggestEveryday("cycling"));
        await ctx.Database.EnsureDeletedAsync();
    }
}
