using System.IO.Compression;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#293: best efforts, route records and splits by talking. Each run is named and dated apart (2017): the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpRouteToolsTests(PostgresFixture db)
{
    private static readonly string Fixture = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "run-with-hr.gpx"));

    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task Ok(Task<HttpResponseMessage> request) => (await request).EnsureSuccessStatusCode();

    private static string GzipBase64(string xml)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(Encoding.UTF8.GetBytes(xml));
        return Convert.ToBase64String(ms.ToArray());
    }

    /// <summary>A run with the fixture's track (10.4 km with heart rate), logged on its day.</summary>
    private static async Task<Guid> LogRun(HttpClient session, DateTime at)
    {
        var created = await session.PostAsJsonAsync("/api/logs", new
        {
            name = $"Mcp run {Guid.NewGuid():N}"[..16],
            loggedAt = at,
            exercises = new[]
            {
                new
                {
                    exerciseId = Guid.NewGuid(), order = 0, gpxData = GzipBase64(Fixture),
                    sets = new[] { new { type = "Cardio", order = 0, duration = "01:00:00", distance = 10m, distanceUnit = "Km" } },
                },
            },
        });
        created.EnsureSuccessStatusCode();
        return (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
    }

    private static List<string?> Names(JsonElement tools) => [.. tools.GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString())];

    [SkippableFact]
    public async Task Runs_with_gps_give_each_distances_best_time_and_when()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var id = await LogRun(session, new DateTime(2017, 3, 4, 9, 0, 0, DateTimeKind.Utc));

        var all = await Run(reader, "get_best_efforts", new { });

        var records = all.GetProperty("records").EnumerateArray().ToList();
        var fiveK = records.Single(r => r.GetProperty("key").GetString() == "5k");
        Assert.Equal("5 km", fiveK.GetProperty("label").GetString());
        Assert.Equal("Running", fiveK.GetProperty("sport").GetString());
        Assert.InRange(fiveK.GetProperty("durationS").GetDouble(), 600, 3000);
        Assert.True(fiveK.GetProperty("when").GetDateTime().Year >= 2017);
        Assert.NotEqual(Guid.Empty, fiveK.GetProperty("workoutId").GetGuid());
        Assert.Contains(records, r => r.GetProperty("key").GetString() == "1k");
        Assert.DoesNotContain((await Run(reader, "get_best_efforts", new { sport = "Cycling" })).GetProperty("records").EnumerateArray(),
            r => r.GetProperty("sport").GetString() != "Cycling");

        var mine = await Run(reader, "get_activity_best_efforts", new { id });
        Assert.Contains(mine.GetProperty("efforts").EnumerateArray(), e => e.GetProperty("key").GetString() == "5k" && e.GetProperty("durationS").GetDouble() > 0);
    }

    [SkippableFact]
    public async Task A_run_gives_pace_and_heart_rate_per_km()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var id = await LogRun(session, new DateTime(2017, 3, 5, 9, 0, 0, DateTimeKind.Utc));

        var shown = await Run(reader, "get_splits", new { id });

        var splits = shown.GetProperty("splits").EnumerateArray().ToList();
        Assert.Equal(11, splits.Count);
        Assert.Equal(Enumerable.Range(1, 11), splits.Select(s => s.GetProperty("km").GetInt32()));
        Assert.All(splits, s => Assert.InRange(s.GetProperty("paceSecPerKm").GetDouble(), 120, 1200));
        Assert.Equal(1000, splits[0].GetProperty("distanceM").GetDouble());
        Assert.InRange(splits[^1].GetProperty("distanceM").GetDouble(), 100, 999);
        Assert.True(splits[0].GetProperty("avgHr").GetInt32() > 60);
        var unknown = await Call(reader, "tools/call", new { name = "get_splits", arguments = new { id = Guid.NewGuid() } });
        Assert.True(unknown.GetProperty("isError").GetBoolean());
    }

    [SkippableTheory]
    [InlineData("get_best_efforts")]
    [InlineData("get_activity_best_efforts")]
    [InlineData("get_splits")]
    public async Task With_cardio_off_the_tools_are_not_listed_and_are_refused(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        Assert.Contains(tool, Names(await Tools(reader)));
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new Dictionary<string, bool> { ["cardio"] = false } }));
        try
        {
            Assert.DoesNotContain(tool, Names(await Tools(reader)));
            var refused = await Call(reader, "tools/call", new { name = tool, arguments = new { id = Guid.NewGuid() } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            Assert.Contains("turned off", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
        finally
        {
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new Dictionary<string, bool> { ["cardio"] = true } }));
        }
    }
}
