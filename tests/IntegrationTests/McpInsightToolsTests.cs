using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#294: chart series, one workout's insight and rating insights by talking. Each test logs its squats in a year of its own (2013–2015): the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpInsightToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task Ok(Task<HttpResponseMessage> request) => (await request).EnsureSuccessStatusCode();

    private static List<string?> Names(JsonElement tools) => [.. tools.GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString())];

    /// <summary>A squat session a day for fifteen days from 1 February of its own year (each test has one: the user is shared), a little heavier each time; the ids oldest first.</summary>
    private static async Task<List<Guid>> LogSquats(HttpClient session, int year)
    {
        var squat = (await session.GetFromJsonAsync<JsonElement>("/api/exercises?name=Squat")).EnumerateArray()
            .First(e => e.GetProperty("name").GetString() == "Squat").GetProperty("id").GetGuid();
        var ids = new List<Guid>();
        for (var i = 0; i < 15; i++)
        {
            var created = await session.PostAsJsonAsync("/api/logs", new
            {
                name = $"Mcp series {Guid.NewGuid():N}"[..20],
                loggedAt = new DateTime(year, 2, 1 + i, 18, 0, 0, DateTimeKind.Utc),
                exercises = new[]
                {
                    new
                    {
                        exerciseId = squat, order = 0,
                        sets = new[]
                        {
                            new { type = "Strength", order = 0, reps = 5, weight = 100 + i * 2 + (i % 3), weightUnit = "Kg" },
                            new { type = "Strength", order = 1, reps = 5, weight = 100 + i * 2 + (i % 3), weightUnit = "Kg" },
                        },
                    },
                },
            });
            created.EnsureSuccessStatusCode();
            ids.Add((await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid());
        }
        return ids;
    }

    [SkippableFact]
    public async Task A_lift_comes_as_dated_points_and_weekly_when_the_range_is_long()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        await LogSquats(session, 2015);

        var daily = await Run(reader, "get_series", new { kind = "lift", name = "Squat", from = "2015-01-01", to = "2015-03-01" });
        var weekly = await Run(reader, "get_series", new { kind = "lift", name = "Squat", from = "2015-01-01", to = "2016-12-31" });

        Assert.Equal("session", daily.GetProperty("bucket").GetString());
        var sessions = daily.GetProperty("liftPoints").EnumerateArray().ToList();
        Assert.Equal(15, sessions.Count);
        Assert.Equal("2015-02-01", sessions[0].GetProperty("date").GetString());
        Assert.True(sessions[^1].GetProperty("e1rmKg").GetDecimal() > sessions[0].GetProperty("e1rmKg").GetDecimal());
        Assert.Equal("Squat", daily.GetProperty("name").GetString());
        Assert.Equal(15, daily.GetProperty("lift").GetProperty("sessions").GetInt32());
        Assert.Equal("week", weekly.GetProperty("bucket").GetString());
        var weeks = weekly.GetProperty("liftPoints").EnumerateArray().ToList();
        Assert.InRange(weeks.Count, 2, 4);
        Assert.All(weeks, w => Assert.Equal(DayOfWeek.Monday, DateOnly.Parse(w.GetProperty("date").GetString()!).DayOfWeek));
        Assert.Equal(15, weeks.Sum(w => w.GetProperty("sessions").GetInt32()));
        Assert.Equal(JsonValueKind.Null, weekly.GetProperty("musclePoints").ValueKind);
    }

    [SkippableFact]
    public async Task Muscle_training_and_cardio_series_come_per_bucket_and_an_unclear_name_returns_candidates()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        await LogSquats(session, 2014);

        var training = await Run(reader, "get_series", new { kind = "training", from = "2014-02-01", to = "2014-02-28", bucket = "week" });
        var muscle = await Run(reader, "get_series", new { kind = "muscle", name = "Legs", from = "2014-02-01", to = "2014-02-28", bucket = "week" });
        var cardio = await Run(reader, "get_series", new { kind = "cardio", from = "2014-02-01", to = "2014-02-28", bucket = "week" });

        Assert.Equal(15, training.GetProperty("trainingPoints").EnumerateArray().Sum(p => p.GetProperty("workouts").GetInt32()));
        Assert.Equal(30, muscle.GetProperty("musclePoints").EnumerateArray().Sum(p => p.GetProperty("sets").GetInt32()));
        Assert.Equal("Legs", muscle.GetProperty("name").GetString());
        Assert.Equal(0, cardio.GetProperty("cardioPoints").EnumerateArray().Sum(p => p.GetProperty("sessions").GetInt32()));
        var unclear = await Call(reader, "tools/call", new { name = "get_series", arguments = new { kind = "muscle", name = "Elbows" } });
        Assert.True(unclear.GetProperty("isError").GetBoolean());
        Assert.Contains("Try:", unclear.GetProperty("content")[0].GetProperty("text").GetString());
        Assert.True((await Call(reader, "tools/call", new { name = "get_series", arguments = new { kind = "lift", name = "Sqat" } })).GetProperty("isError").GetBoolean());
    }

    [SkippableFact]
    public async Task A_workout_comes_with_the_insight_the_app_shows_for_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var last = (await LogSquats(session, 2013))[^1];

        var shown = await Run(reader, "get_workout_insight", new { id = last });

        var inApp = await session.GetFromJsonAsync<JsonElement>($"/api/insights/workouts/{last}");
        Assert.Equal(JsonValueKind.Object, inApp.GetProperty("insight").ValueKind);
        Assert.Equal(inApp.GetProperty("insight").GetProperty("percent").GetDouble(), shown.GetProperty("insight").GetProperty("percent").GetDouble());
        Assert.Equal(inApp.GetProperty("insight").GetProperty("days").GetInt32(), shown.GetProperty("insight").GetProperty("days").GetInt32());
        var none = await Run(reader, "get_workout_insight", new { id = Guid.NewGuid() });
        Assert.Equal(JsonValueKind.Null, none.GetProperty("insight").ValueKind);
    }

    [SkippableFact]
    public async Task Saying_an_insight_is_nonsense_stores_the_apps_thumbs_down_and_it_can_be_taken_back()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        using var reader = await WithToken(factory, session, "read");
        var me = new UserId((await session.GetFromJsonAsync<JsonElement>("/api/users/me")).GetProperty("id").GetGuid());

        async Task<bool?> Stored()
        {
            using var scope = factory.Services.CreateScope();
            var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
            return (await new InsightFeedbackRepository(ctx).ForUser(me)).SingleOrDefault(f => f.Outcome == "Volume" && f.Predictor == "SleepThreeNights")?.Useful;
        }

        var down = await Run(writer, "rate_insight", new { outcome = "Volume", predictor = "SleepThreeNights", rating = "down" });

        Assert.Equal("down", down.GetProperty("rating").GetString());
        Assert.False(await Stored());
        await Run(writer, "rate_insight", new { outcome = "Volume", predictor = "SleepThreeNights", rating = "up" });
        Assert.True(await Stored());
        await Run(writer, "rate_insight", new { outcome = "Volume", predictor = "SleepThreeNights", rating = "none" });
        Assert.Null(await Stored());
        Assert.True((await Call(writer, "tools/call", new { name = "rate_insight", arguments = new { outcome = "Volume", predictor = "Moon", rating = "down" } })).GetProperty("isError").GetBoolean());
        Assert.True((await Call(writer, "tools/call", new { name = "rate_insight", arguments = new { outcome = "Volume", predictor = "SleepThreeNights", rating = "meh" } })).GetProperty("isError").GetBoolean());
        Assert.True((await Call(writer, "tools/call", new { name = "rate_insight", arguments = new { outcome = "Volume", predictor = "SleepThreeNights", rating = "down", dismiss = true } })).GetProperty("isError").GetBoolean());
        var refused = await Call(reader, "tools/call", new { name = "rate_insight", arguments = new { outcome = "Volume", predictor = "SleepThreeNights", rating = "down" } });
        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("write", refused.GetProperty("content")[0].GetProperty("text").GetString());
        Assert.NotNull((await Run(reader, "list_insights", new { })).GetProperty("state").GetString());
    }

    [SkippableTheory]
    [InlineData("get_series", "feedback", "insights")]
    [InlineData("get_workout_insight", "feedback", "insights")]
    [InlineData("list_insights", "feedback", "insights")]
    [InlineData("rate_insight", "feedback", "insights")]
    [InlineData("get_series", "modules", "trainingScience")]
    [InlineData("rate_insight", "modules", "trainingScience")]
    public async Task With_insights_off_the_tools_are_not_listed_and_are_refused(string tool, string group, string setting)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        Assert.Contains(tool, Names(await Tools(writer)));
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new Dictionary<string, object> { [group] = new Dictionary<string, bool> { [setting] = false } }));
        try
        {
            Assert.DoesNotContain(tool, Names(await Tools(writer)));
            var refused = await Call(writer, "tools/call", new { name = tool, arguments = new { kind = "training", id = Guid.NewGuid(), outcome = "Volume", predictor = "SleepThreeNights", rating = "down" } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            Assert.Contains("turned off", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
        finally
        {
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new Dictionary<string, object> { [group] = new Dictionary<string, bool> { [setting] = true } }));
        }
    }
}
