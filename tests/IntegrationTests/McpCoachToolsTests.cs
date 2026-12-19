using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The coach tools of the MCP epic (#286): logging set by set, undoing, readiness.</summary>
[Collection(PostgresCollection.Name)]
public class McpCoachToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static object Sets(string exercise, int count, int reps = 8) =>
        new { exercise, sets = Enumerable.Repeat(new { reps, weight = 80 }, count).ToArray() };

    private static IEnumerable<JsonElement> SetsOf(JsonElement workout, int exercise) =>
        workout.GetProperty("exercises")[exercise].GetProperty("sets").EnumerateArray();

    [SkippableFact]
    public async Task Sets_without_an_id_go_on_the_workout_of_today_and_carry_on_its_exercise()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp sets {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 3) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var more = await Run(writer, "log_sets", new { exercises = new[] { Sets("Squat", 2, reps: 5), Sets("Bench Press", 1) } });

        Assert.Equal(id, more.GetProperty("workoutId").GetGuid());
        Assert.Equal(6, more.GetProperty("setsInWorkout").GetInt32());
        var stored = await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");
        Assert.Equal(2, stored.GetProperty("exercises").GetArrayLength());
        Assert.Equal([0, 1, 2, 3, 4], SetsOf(stored, 0).Select(s => s.GetProperty("order").GetInt32()).Order());
    }

    [SkippableFact]
    public async Task Sets_on_an_unclear_exercise_log_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp sets {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 2) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var output = await Run(writer, "log_sets", new { workoutId = id, exercises = new[] { Sets("Squ", 1) } });

        Assert.NotEmpty(output.GetProperty("unclear")[0].GetProperty("candidates").EnumerateArray());
        Assert.Equal(2, SetsOf(await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}"), 0).Count());
    }

    [SkippableFact]
    public async Task Undo_takes_the_last_set_off_and_keeps_the_only_one()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp undo {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 2) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var undone = await Run(writer, "undo_last_set", new { workoutId = id });
        Assert.Equal(1, undone.GetProperty("setsInWorkout").GetInt32());

        var refused = await Call(writer, "tools/call", new { name = "undo_last_set", arguments = new { workoutId = id } });
        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("only set", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    [SkippableTheory]
    [InlineData("log_sets")]
    [InlineData("undo_last_set")]
    public async Task A_read_token_cannot_write(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var refused = await Call(reader, "tools/call", new { name = tool, arguments = new { } });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("write scope", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    [SkippableFact]
    public async Task Readiness_is_listed_and_follows_the_health_module()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        Assert.Contains("get_readiness", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = false } })).EnsureSuccessStatusCode();
        try
        {
            Assert.DoesNotContain("get_readiness", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task What_if_gives_weight_per_week_with_a_range_and_says_when_it_uses_the_formula()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "log_body_weight", new { weightKg = 80, date = DateTime.UtcNow.ToString("yyyy-MM-dd") });

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = false } })).EnsureSuccessStatusCode();
        try
        {
            var projection = (await Run(writer, "what_if", new
            {
                intakeKcal = 2200,
                weeks = 8,
                training = new[] { new { kind = "Running", sessionsPerWeek = 2 } },
            })).GetProperty("projection");

            Assert.Equal("Formula", projection.GetProperty("expenditureSource").GetString());
            Assert.Equal(9, projection.GetProperty("weeks").GetArrayLength());
            var last = projection.GetProperty("weeks")[8];
            Assert.True(last.GetProperty("lowKg").GetDouble() < last.GetProperty("weightKg").GetDouble());
            Assert.True(last.GetProperty("highKg").GetDouble() > last.GetProperty("weightKg").GetDouble());
            Assert.Contains(projection.GetProperty("training")[0].GetProperty("basis").GetString(), new[] { "Sessions", "MetEstimate" });
            Assert.True(projection.GetProperty("training")[0].GetProperty("kcalPerSession").GetInt32() > 0);
            Assert.Contains("formula", projection.GetProperty("rangeBasis").GetString());
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task What_if_follows_the_nutrition_module()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        Assert.Contains("what_if", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            Assert.DoesNotContain("what_if", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }
}
