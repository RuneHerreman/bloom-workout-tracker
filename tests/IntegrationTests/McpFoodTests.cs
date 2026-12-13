using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The MCP food tools (#132) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class McpFoodTests(PostgresFixture db)
{
    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<HttpClient> WithToken(BloomApiFactory factory, HttpClient session, params string[] scopes)
    {
        var response = await session.PostAsJsonAsync("/api/users/me/access-tokens", new { name = $"mcp {Guid.NewGuid():N}", scopes });
        response.EnsureSuccessStatusCode();
        var secret = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("secret").GetString();
        var client = factory.NewClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    /// <summary>One JSON-RPC call; the answer comes as JSON or as one server-sent event.</summary>
    private static async Task<JsonElement> Call(HttpClient client, string method, object parameters)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/mcp")
        {
            Content = JsonContent.Create(new { jsonrpc = "2.0", id = 1, method, @params = parameters }),
        };
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {text}");
        var json = text.TrimStart().StartsWith('{') ? text : text.Split('\n').Last(l => l.StartsWith("data:", StringComparison.Ordinal))[5..];
        return JsonDocument.Parse(json).RootElement.GetProperty("result");
    }

    private static Task<JsonElement> Tools(HttpClient client) => Call(client, "tools/list", new { });

    [SkippableFact]
    public async Task A_read_token_reads_a_day_but_cannot_log()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var tools = (await Tools(reader)).GetProperty("tools").EnumerateArray().ToList();
        Assert.Equal(["get_food_day", "log_food", "search_my_foods"],
            tools.Select(t => t.GetProperty("name").GetString()!).Order());
        // Services and the signed-in user are not arguments the assistant fills in.
        var arguments = tools.Single(t => t.GetProperty("name").GetString() == "log_food")
            .GetProperty("inputSchema").GetProperty("properties").EnumerateObject().Select(p => p.Name).Order();
        Assert.Equal(["at", "date", "items"], arguments);

        var day = await Call(reader, "tools/call", new { name = "get_food_day", arguments = new { date = "2026-12-07" } });
        Assert.False(day.TryGetProperty("isError", out var failed) && failed.GetBoolean());

        var refused = await Call(reader, "tools/call", new
        {
            name = "log_food",
            arguments = new { items = new[] { new { name = "Snack", kcal = 100 } } },
        });
        Assert.True(refused.GetProperty("isError").GetBoolean());
    }

    [SkippableFact]
    public async Task Without_a_token_there_is_no_way_in()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var anonymous = factory.NewClient();
        using var session = await SignedIn(factory);

        foreach (var client in (HttpClient[])[anonymous, session])
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/mcp", new { })).StatusCode);
    }

    [SkippableFact]
    public async Task With_nutrition_off_the_food_tools_are_not_listed()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            Assert.Empty((await Tools(reader)).GetProperty("tools").EnumerateArray());
        }
        finally
        {
            // The database is shared with other tests.
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }
}
