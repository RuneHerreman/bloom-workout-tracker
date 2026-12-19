using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>MCP Apps (#308): the set logger, readiness gauge and week heatmap widgets, and plain clients left as they were.</summary>
[Collection(PostgresCollection.Name)]
public class McpAppsTests(PostgresFixture db)
{
    private const string Mime = "text/html;profile=mcp-app";

    private static readonly Dictionary<string, string> Widgets = new()
    {
        ["log_sets"] = "ui://bloom/set-logger",
        ["get_readiness"] = "ui://bloom/readiness",
        ["get_weekly_summary"] = "ui://bloom/week",
    };

    private static async Task<List<JsonElement>> Resources(HttpClient client) =>
        (await Call(client, "resources/list", new { })).GetProperty("resources").EnumerateArray().ToList();

    [SkippableFact]
    public async Task The_widgets_are_listed_and_served_as_self_contained_mcp_app_pages()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var listed = await Resources(reader);
        foreach (var uri in Widgets.Values)
        {
            Assert.Contains(listed, r => r.GetProperty("uri").GetString() == uri && r.GetProperty("mimeType").GetString() == Mime);

            var content = (await Call(reader, "resources/read", new { uri })).GetProperty("contents")[0];
            Assert.Equal(Mime, content.GetProperty("mimeType").GetString());
            var html = content.GetProperty("text").GetString()!;
            Assert.StartsWith("<!DOCTYPE html>", html, StringComparison.Ordinal);
            // The shared CSS and bridge are put inline, and nothing is loaded from elsewhere.
            Assert.DoesNotContain("/*BRIDGE_JS*/", html, StringComparison.Ordinal);
            Assert.DoesNotContain("/*WIDGET_CSS*/", html, StringComparison.Ordinal);
            Assert.Contains("ui/initialize", html, StringComparison.Ordinal);
            Assert.Contains("prefers-color-scheme: dark", html, StringComparison.Ordinal);
            Assert.DoesNotContain("<script src", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("<link", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("@import", html, StringComparison.Ordinal);
        }
    }

    [SkippableFact]
    public async Task Each_tool_links_its_widget_in_the_list_and_on_its_result()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var tools = (await Tools(writer)).GetProperty("tools").EnumerateArray().ToDictionary(t => t.GetProperty("name").GetString()!);
        foreach (var (tool, uri) in Widgets)
        {
            var meta = tools[tool].GetProperty("_meta");
            Assert.Equal(uri, meta.GetProperty("ui").GetProperty("resourceUri").GetString());
            Assert.Equal(uri, meta.GetProperty("ui/resourceUri").GetString());
        }
        Assert.False(tools["get_workout"].TryGetProperty("_meta", out var none) && none.TryGetProperty("ui", out _));

        var results = new Dictionary<string, JsonElement>
        {
            ["get_readiness"] = await Call(writer, "tools/call", new { name = "get_readiness", arguments = new { } }),
            ["get_weekly_summary"] = await Call(writer, "tools/call", new { name = "get_weekly_summary", arguments = new { } }),
            ["log_sets"] = await Call(writer, "tools/call", new
            {
                name = "log_sets",
                arguments = new { exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 8, weight = 60 } } } } },
            }),
        };
        foreach (var (tool, result) in results)
        {
            Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
            Assert.Equal(Widgets[tool], result.GetProperty("_meta").GetProperty("ui").GetProperty("resourceUri").GetString());
        }
    }

    [SkippableFact]
    public async Task A_client_without_mcp_apps_still_gets_the_answer_as_json_text()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var result = await Call(reader, "tools/call", new { name = "get_weekly_summary", arguments = new { week = "2026-12-14" } });

        var content = result.GetProperty("content");
        Assert.Equal(1, content.GetArrayLength());
        Assert.Equal("text", content[0].GetProperty("type").GetString());
        var week = JsonElement.Parse(content[0].GetProperty("text").GetString()!);
        Assert.Equal("2026-12-14", week.GetProperty("from").GetString());
        Assert.Equal(7, week.GetProperty("days").GetArrayLength());
    }

    [SkippableFact]
    public async Task The_set_logger_on_a_read_only_token_is_told_it_can_only_read()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        // What the widget's Log button sends through the host.
        var refused = await Call(reader, "tools/call", new
        {
            name = "log_sets",
            arguments = new { exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 9, weight = 60 } } } } },
        });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("can only read", refused.GetProperty("content")[0].GetProperty("text").GetString(), StringComparison.Ordinal);
    }

    [SkippableFact]
    public async Task The_readiness_gauge_goes_with_training_science()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = false } })).EnsureSuccessStatusCode();
        try
        {
            var uris = (await Resources(reader)).Select(r => r.GetProperty("uri").GetString()).ToList();
            Assert.DoesNotContain("ui://bloom/readiness", uris);
            Assert.Contains("ui://bloom/week", uris);
            Assert.Contains("ui://bloom/set-logger", uris);

            var read = await Message(reader, "resources/read", new { uri = "ui://bloom/readiness" });
            Assert.Contains("Training science", read.GetProperty("error").GetProperty("message").GetString(), StringComparison.Ordinal);
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = true } })).EnsureSuccessStatusCode();
        }
    }
}
