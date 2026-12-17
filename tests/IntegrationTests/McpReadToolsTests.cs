using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The MCP read tools (#70) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class McpReadToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    [SkippableFact]
    public async Task The_tools_are_listed_with_descriptions_and_schemas()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var tools = (await Tools(reader)).GetProperty("tools").EnumerateArray().ToList();

        Assert.Superset(
            new HashSet<string>
            {
                "list_workouts", "get_workout", "get_exercise_history", "get_prs", "get_body_metrics", "get_health_metrics",
                "get_weekly_summary", "search_exercises",
            },
            tools.Select(t => t.GetProperty("name").GetString()!).ToHashSet());
        Assert.All(tools, t =>
        {
            Assert.False(string.IsNullOrWhiteSpace(t.GetProperty("description").GetString()));
            Assert.Equal("object", t.GetProperty("inputSchema").GetProperty("type").GetString());
        });
    }

    [SkippableFact]
    public async Task A_logged_squat_shows_up_for_its_owner_only()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        // The seeded catalog calls it "Squat"; people say "Back Squat".
        var catalog = await session.GetFromJsonAsync<JsonElement>("/api/exercises?name=Squat");
        var squat = catalog.EnumerateArray().First(e => e.GetProperty("name").GetString() == "Squat").GetProperty("id").GetGuid();
        var name = $"Mcp legs {Guid.NewGuid():N}";
        (await session.PostAsJsonAsync("/api/logs", new
        {
            name,
            loggedAt = "2026-12-01T18:00:00Z",
            exercises = new[]
            {
                new { exerciseId = squat, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 100, weightUnit = "Kg" } } },
            },
        })).EnsureSuccessStatusCode();

        var history = await Run(reader, "get_exercise_history", new { exercise = "Back Squat" });
        Assert.Equal("Squat", history.GetProperty("exercise").GetString());
        var latest = history.GetProperty("sessions").EnumerateArray().First(s => s.GetProperty("date").GetString() == "2026-12-01");
        Assert.True(latest.GetProperty("topSet").GetProperty("weightKg").GetDecimal() >= 100);
        Assert.True(latest.GetProperty("e1rmKg").GetDecimal() > 100);

        var listed = (await Run(reader, "list_workouts", new { from = "2026-12-01", to = "2026-12-01" }))
            .GetProperty("workouts").EnumerateArray().First(w => w.GetProperty("name").GetString() == name);
        var id = listed.GetProperty("id").GetGuid();
        Assert.Equal(name, (await Run(reader, "get_workout", new { id })).GetProperty("name").GetString());

        // Someone else's token sees none of it.
        using var other = factory.NewClient();
        var email = $"mcp-{Guid.NewGuid():N}@example.com";
        (await other.PostAsJsonAsync("/api/users/register", new
        {
            email,
            username = $"mcp{Guid.NewGuid():N}"[..20],
            password = "Str0ng-Passw0rd!",
            firstName = "Other",
            lastName = "Person",
            weight = 80,
            height = 180,
            activeDays = 3,
            birthDate = "1990-01-01",
        })).EnsureSuccessStatusCode();
        (await other.PostAsJsonAsync("/api/users/login", new { email, password = "Str0ng-Passw0rd!" })).EnsureSuccessStatusCode();
        using var stranger = await WithToken(factory, other, "read");

        Assert.Empty((await Run(stranger, "list_workouts", new { })).GetProperty("workouts").EnumerateArray());
        Assert.Empty((await Run(stranger, "get_exercise_history", new { exercise = "Squat" })).GetProperty("sessions").EnumerateArray());
        var refused = await Call(stranger, "tools/call", new { name = "get_workout", arguments = new { id } });
        Assert.True(refused.GetProperty("isError").GetBoolean());
    }

    [SkippableFact]
    public async Task With_health_data_off_its_tool_is_not_offered()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = false } })).EnsureSuccessStatusCode();
        try
        {
            var names = (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString());
            Assert.DoesNotContain("get_health_metrics", names);
            var refused = await Call(reader, "tools/call", new { name = "get_health_metrics", arguments = new { } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
        }
        finally
        {
            // The database is shared with other tests.
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = true } })).EnsureSuccessStatusCode();
        }
    }
}
