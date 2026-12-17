using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The MCP food tools (#132) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class McpFoodTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task A_read_token_reads_a_day_but_cannot_log()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var tools = (await Tools(reader)).GetProperty("tools").EnumerateArray().ToList();
        Assert.Superset(new HashSet<string> { "get_food_day", "log_food", "search_my_foods" },
            tools.Select(t => t.GetProperty("name").GetString()!).ToHashSet());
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
            var names = (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()!).ToList();
            Assert.DoesNotContain("get_food_day", names);
            Assert.DoesNotContain("log_food", names);
            Assert.DoesNotContain("search_my_foods", names);
            Assert.Contains("list_workouts", names);
        }
        finally
        {
            // The database is shared with other tests.
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }
}
