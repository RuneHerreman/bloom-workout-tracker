using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The confirmed two-step delete of the MCP tools (#288).</summary>
[Collection(PostgresCollection.Name)]
public class McpDeleteToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<Guid> LogWorkout(HttpClient writer) =>
        (await Run(writer, "log_workout", new
        {
            name = $"Mcp delete {Guid.NewGuid():N}",
            exercises = new[] { new { exercise = "Squat", sets = new[] { new { reps = 5, weight = 100 } } } },
        })).GetProperty("workoutId").GetGuid();

    [SkippableFact]
    public async Task Without_confirm_nothing_is_deleted_and_the_code_deletes_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var id = await LogWorkout(writer);

        var preview = await Run(writer, "delete_workout", new { workoutId = id });

        Assert.False(preview.GetProperty("deleted").GetBoolean());
        Assert.Contains("1 sets", preview.GetProperty("willDelete").GetString());
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{id}")).StatusCode);

        var done = await Run(writer, "delete_workout", new { workoutId = id, confirm = preview.GetProperty("confirmCode").GetString() });

        Assert.True(done.GetProperty("deleted").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await session.GetAsync($"/api/logs/{id}")).StatusCode);
    }

    [SkippableFact]
    public async Task The_code_of_another_item_deletes_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var first = await LogWorkout(writer);
        var second = await LogWorkout(writer);
        var codeOfFirst = (await Run(writer, "delete_workout", new { workoutId = first })).GetProperty("confirmCode").GetString();

        var refused = await Call(writer, "tools/call", new { name = "delete_workout", arguments = new { workoutId = second, confirm = codeOfFirst } });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{second}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{first}")).StatusCode);
    }

    [SkippableFact]
    public async Task An_unknown_id_is_nothing_of_yours()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var refused = await Call(writer, "tools/call", new { name = "delete_workout", arguments = new { workoutId = Guid.NewGuid() } });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("No workout of yours has that id", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    [SkippableFact]
    public async Task A_weigh_in_is_deleted_the_same_way()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "log_body_weight", new { weightKg = 80.5, date = "2020-01-05" });

        var preview = await Run(writer, "delete_body_weight", new { date = "2020-01-05" });
        Assert.Contains("80.5", preview.GetProperty("willDelete").GetString());
        await Run(writer, "delete_body_weight", new { date = "2020-01-05", confirm = preview.GetProperty("confirmCode").GetString() });

        var left = await Run(writer, "get_body_metrics", new { from = "2020-01-05", to = "2020-01-05" });
        Assert.Empty(left.GetProperty("entries").EnumerateArray());
    }

    [SkippableTheory]
    [InlineData("delete_workout")]
    [InlineData("delete_body_weight")]
    public async Task A_read_token_cannot_delete(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var refused = await Call(reader, "tools/call", new { name = tool, arguments = new { } });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("write scope", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    /// <summary>A client that can show a yes/no dialog, on a protocol version with sessions (<paramref name="protocol"/>; null: the SDK's newest, without).</summary>
    private static async Task<McpClient> ClientThatAnswers(HttpClient http, string answer, List<string> asked, string? protocol = "2025-06-18")
    {
        var transport = new HttpClientTransport(new HttpClientTransportOptions { Endpoint = new Uri(http.BaseAddress!, "/api/mcp") }, http, ownsHttpClient: false);
        return await McpClient.CreateAsync(transport, new McpClientOptions
        {
            ProtocolVersion = protocol,
            Capabilities = new ClientCapabilities { Elicitation = new ElicitationCapability { Form = new FormElicitationCapability() } },
            Handlers = new McpClientHandlers
            {
                ElicitationHandler = (request, _) =>
                {
                    asked.Add(request!.Message);
                    return ValueTask.FromResult(new ElicitResult
                    {
                        Action = answer == "cancel" ? "cancel" : "accept",
                        Content = answer == "cancel" ? null : new Dictionary<string, JsonElement> { ["confirm"] = JsonSerializer.SerializeToElement(answer == "yes") },
                    });
                },
            },
        });
    }

    [SkippableTheory]
    [InlineData("yes", true)]
    [InlineData("no", false)]
    [InlineData("cancel", false)]
    public async Task A_client_that_can_ask_gets_a_yes_no_dialog_and_deletes_in_one_call(string answer, bool deleted)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var id = await LogWorkout(writer);
        var asked = new List<string>();
        await using var client = await ClientThatAnswers(writer, answer, asked);

        var result = await client.CallToolAsync("delete_workout", new Dictionary<string, object?> { ["workoutId"] = id });

        Assert.Single(asked);
        Assert.Contains("1 sets", asked[0]);
        var body = JsonElement.Parse(((TextContentBlock)result.Content[0]).Text);
        Assert.Equal(deleted, body.GetProperty("deleted").GetBoolean());
        Assert.Equal(deleted ? HttpStatusCode.NotFound : HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{id}")).StatusCode);
    }

    [SkippableFact]
    public async Task A_client_on_a_protocol_without_sessions_gets_the_two_call_delete()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var id = await LogWorkout(writer);
        var asked = new List<string>();
        await using var client = await ClientThatAnswers(writer, "yes", asked, protocol: null);

        var result = await client.CallToolAsync("delete_workout", new Dictionary<string, object?> { ["workoutId"] = id });

        // No session to ask over (protocol 2026-07-28 and later): nothing deleted yet, a code to confirm with.
        Assert.Empty(asked);
        var body = JsonElement.Parse(((TextContentBlock)result.Content[0]).Text);
        Assert.False(body.GetProperty("deleted").GetBoolean());
        Assert.False(string.IsNullOrEmpty(body.GetProperty("confirmCode").GetString()));
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{id}")).StatusCode);
    }
}
