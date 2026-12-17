using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The MCP write tools (#71) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class McpWriteToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static object Squats(string exercise) =>
        new { exercise, sets = Enumerable.Repeat(new { reps = 8, weight = 80 }, 3).ToArray() };

    [SkippableFact]
    public async Task A_write_token_logs_a_workout_and_adds_a_note()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var name = $"Mcp log {Guid.NewGuid():N}";

        var logged = await Run(writer, "log_workout", new { name, note = "Felt good", exercises = new[] { Squats("Back Squat") } });
        var id = logged.GetProperty("workoutId").GetGuid();
        await Run(writer, "add_workout_note", new { workoutId = id, note = "Knee fine" });

        var stored = await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");
        Assert.Equal(name, stored.GetProperty("name").GetString());
        Assert.Equal("Felt good\nKnee fine", stored.GetProperty("note").GetString());
    }

    [SkippableFact]
    public async Task An_unclear_exercise_logs_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var name = $"Mcp unclear {Guid.NewGuid():N}";

        var output = await Run(writer, "log_workout", new { name, exercises = new[] { Squats("Squat"), Squats("Squ") } });

        Assert.Equal(JsonValueKind.Null, output.TryGetProperty("workoutId", out var none) ? none.ValueKind : JsonValueKind.Null);
        Assert.NotEmpty(output.GetProperty("unclear")[0].GetProperty("candidates").EnumerateArray());
        Assert.Empty((await session.GetFromJsonAsync<JsonElement>($"/api/logs?name={name}")).EnumerateArray());
    }

    [SkippableTheory]
    [InlineData("log_workout")]
    [InlineData("log_body_weight")]
    [InlineData("add_workout_note")]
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
}
