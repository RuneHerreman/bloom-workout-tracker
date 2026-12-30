using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The app areas MCP didn't reach yet: activity inbox, connected apps, the remaining reads and the profile.</summary>
[Collection(PostgresCollection.Name)]
public class McpAppAreasTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<string> Refused(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.True(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return result.GetProperty("content")[0].GetProperty("text").GetString()!;
    }

    [SkippableFact]
    public async Task Every_new_read_answers_for_a_new_user()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        foreach (var (tool, arguments) in new (string, object)[]
        {
            ("get_activity_inbox", new { }),
            ("get_sources", new { }),
            ("get_critical_speed", new { }),
            ("get_sleep_timing", new { }),
            ("get_weight_noise", new { }),
            ("get_exercise_volume", new { fromMonth = "2020-01" }),
            ("export_food_log", new { from = "2020-01-01", to = "2020-01-03" }),
            ("get_recent_foods", new { }),
            ("list_nutrient_keys", new { }),
            ("get_profile", new { }),
        })
            await Run(reader, tool, arguments);

        var days = await Run(reader, "get_food_days", new { from = "2020-01-01", to = "2020-01-03" });
        Assert.Equal(3, days.GetProperty("days").GetArrayLength());
        var sources = await Run(reader, "get_sources", new { });
        Assert.False(sources.GetProperty("strava").GetProperty("connected").GetBoolean());
        Assert.NotEmpty((await Run(reader, "list_nutrient_keys", new { })).GetProperty("nutrients").EnumerateArray());
    }

    [SkippableFact]
    public async Task The_profile_changes_only_what_is_passed()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var before = await Run(writer, "get_profile", new { });

        var after = await Run(writer, "update_profile", new { firstName = "Mcp", height = 181, sex = "female" });

        Assert.Equal("Mcp", after.GetProperty("firstName").GetString());
        Assert.Equal(181, after.GetProperty("height").GetInt32());
        Assert.Equal("Female", after.GetProperty("sex").GetString());
        Assert.Equal(before.GetProperty("username").GetString(), after.GetProperty("username").GetString());
        Assert.Equal(before.GetProperty("email").GetString(), after.GetProperty("email").GetString());
        Assert.Equal(before.GetProperty("weight").GetDecimal(), after.GetProperty("weight").GetDecimal());

        await Run(writer, "set_technical_points", new { notes = "Brace before every rep" });
        await Run(writer, "set_leaderboard_visibility", new { show = false });
        var profile = await Run(writer, "get_profile", new { });
        Assert.Equal("Brace before every rep", profile.GetProperty("technicalPoints").GetString());
        Assert.False(profile.GetProperty("showOnLeaderboard").GetBoolean());

        await Refused(writer, "update_profile", new { sex = "robot" });
    }

    [SkippableFact]
    public async Task A_workout_is_rated_and_the_rating_cleared()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new
        {
            name = $"Mcp rated {Guid.NewGuid():N}",
            exercises = new[] { new { exercise = "Squat", sets = new[] { new { reps = 5, weight = 100 } } } },
        });
        var workoutId = logged.GetProperty("workoutId").GetGuid();

        await Run(writer, "rate_workout", new { workoutId, sessionRpe = 7 });
        Assert.Equal(7, (await Run(writer, "get_workout", new { id = workoutId })).GetProperty("sessionRpe").GetInt32());
        await Run(writer, "rate_workout", new { workoutId });
        Assert.Equal(JsonValueKind.Null, (await Run(writer, "get_workout", new { id = workoutId })).GetProperty("sessionRpe").ValueKind);

        await Refused(writer, "rate_workout", new { workoutId, sessionRpe = 11 });
    }

    [SkippableFact]
    public async Task Inbox_and_apps_say_what_is_wrong()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        Assert.Equal("Nothing of yours has that id.", await Refused(writer, "dismiss_inbox_activity", new { activityId = Guid.NewGuid() }));
        // A tool that was there before goes the same way: the use case's reason, not the SDK's generic failure.
        Assert.Equal("Nothing of yours has that id.", await Refused(writer, "start_program", new { programId = Guid.NewGuid() }));
        Assert.Equal("Nothing of yours has that id.", await Refused(writer, "set_inbox_rules", new { source = "strava", mode = "Auto" }));
        Assert.Contains("Inbox, Auto or Off", await Refused(writer, "set_inbox_rules", new { source = "strava", mode = "Sometimes" }));
        Assert.Contains("strava, google-health or intervals-icu", await Refused(writer, "sync_sources", new { source = "garmin" }));
        await Run(writer, "sync_sources", new { });
    }

    [SkippableFact]
    public async Task A_read_token_cannot_use_the_new_changes()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        foreach (var (tool, arguments) in new (string, object)[]
        {
            ("accept_inbox_activity", new { activityId = Guid.NewGuid() }),
            ("merge_inbox_activity", new { activityId = Guid.NewGuid(), workoutId = Guid.NewGuid() }),
            ("dismiss_inbox_activity", new { activityId = Guid.NewGuid() }),
            ("reopen_inbox_activity", new { activityId = Guid.NewGuid() }),
            ("set_inbox_rules", new { source = "strava", mode = "Off" }),
            ("sync_sources", new { }),
            ("update_profile", new { firstName = "x" }),
            ("set_technical_points", new { notes = "x" }),
            ("set_leaderboard_visibility", new { show = true }),
            ("rate_workout", new { workoutId = Guid.NewGuid(), sessionRpe = 5 }),
            ("mark_goal_seen", new { goalId = Guid.NewGuid() }),
        })
            Assert.Contains("write", await Refused(reader, tool, arguments));
    }
}
