using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#292: sleep nights, heart rate days, heart rate per set, VO2 max and zones by talking. Dates are 2018–2019 and unique per test: the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpHeartToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task Ok(Task<HttpResponseMessage> request) => (await request).EnsureSuccessStatusCode();

    private static async Task<UserId> Me(HttpClient session) =>
        new((await session.GetFromJsonAsync<JsonElement>("/api/users/me")).GetProperty("id").GetGuid());

    private static async Task Save(BloomApiFactory factory, Func<DomainDbContext, Task> save)
    {
        using var scope = factory.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        await save(ctx);
        await ctx.SaveChangesAsync();
    }

    private static List<string?> Names(JsonElement tools) => [.. tools.GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString())];

    [SkippableFact]
    public async Task A_night_with_stages_comes_with_the_stages_awake_time_and_bed_and_wake_times()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var me = await Me(session);
        var start = new DateTime(2018, 3, 9, 22, 30, 0, DateTimeKind.Utc);
        var stages = SleepStages.Create([
            new(SleepStageKind.Light, 0, 3600), new(SleepStageKind.Light, 3600, 5400), new(SleepStageKind.Deep, 5400, 9000),
            new(SleepStageKind.Awake, 9000, 9600), new(SleepStageKind.Rem, 9600, 12000)]);
        await Save(factory, ctx => new SleepSessionRepository(ctx).Save(SleepSession.Create(
            me, HealthDataSource.Garmin, $"mcp-{Guid.NewGuid():N}", start, start.AddMinutes(210), 60, 190,
            awakeMin: 10, lightMin: 90, deepMin: 60, remMin: 40, stages: stages)));

        var shown = await Run(reader, "get_sleep_night", new { date = "2018-03-10" });

        var night = shown.GetProperty("night");
        Assert.Equal(190, night.GetProperty("asleepMin").GetInt32());
        Assert.Equal(10, night.GetProperty("awakeMin").GetInt32());
        Assert.Equal(60, night.GetProperty("deepMin").GetInt32());
        Assert.Equal("23:30:00", DateTimeOffset.Parse(night.GetProperty("bedtime").GetString()!).TimeOfDay.ToString());
        Assert.Equal("03:00:00", DateTimeOffset.Parse(night.GetProperty("wakeTime").GetString()!).TimeOfDay.ToString());
        // The two neighbouring light stretches are one.
        var spans = night.GetProperty("stages").EnumerateArray().Select(s => (s.GetProperty("stage").GetString(), s.GetProperty("startMin").GetInt32(), s.GetProperty("endMin").GetInt32())).ToList();
        Assert.Equal([("Light", 0, 90), ("Deep", 90, 150), ("Awake", 150, 160), ("Rem", 160, 200)], spans);
        Assert.Equal(JsonValueKind.Null, (await Run(reader, "get_sleep_night", new { date = "2018-03-11" })).GetProperty("night").ValueKind);
    }

    [SkippableFact]
    public async Task A_day_of_heart_rate_comes_per_five_minutes()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var me = await Me(session);
        var offsets = Enumerable.Range(0, 30).Select(i => 36000 + i * 60).ToList();
        await Save(factory, ctx => new HeartRateDayRepository(ctx).Save(HeartRateDay.Create(
            me, new DateOnly(2018, 4, 12), HealthDataSource.Garmin, HeartRateSamples.Create(offsets, offsets.Select((_, i) => i < 5 ? 60 : 100).ToList()))));

        var day = await Run(reader, "get_heart_rate_day", new { date = "2018-04-12" });

        var slots = day.GetProperty("slots").EnumerateArray().ToList();
        Assert.Equal(6, slots.Count);
        Assert.Equal(600, slots[0].GetProperty("minute").GetInt32());
        Assert.Equal(60, slots[0].GetProperty("bpm").GetInt32());
        Assert.Equal(100, slots[1].GetProperty("bpm").GetInt32());
        Assert.Equal(60, day.GetProperty("minBpm").GetInt32());
        Assert.Equal(100, day.GetProperty("maxBpm").GetInt32());
    }

    [SkippableFact]
    public async Task A_workout_with_a_recording_gives_the_peak_and_average_per_set_and_confirming_keeps_them()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        using var reader = await WithToken(factory, session, "read");
        var me = await Me(session);
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { ["setHeartRate"] = true } }));
        try
        {
            var squat = (await session.GetFromJsonAsync<JsonElement>("/api/exercises?name=Squat")).EnumerateArray()
                .First(e => e.GetProperty("name").GetString() == "Squat").GetProperty("id").GetGuid();
            var started = new DateTime(2018, 5, 14, 10, 0, 0, DateTimeKind.Utc);
            var created = await session.PostAsJsonAsync("/api/logs", new
            {
                name = $"Mcp hr {Guid.NewGuid():N}",
                loggedAt = started,
                exercises = new[]
                {
                    new
                    {
                        exerciseId = squat, order = 0,
                        sets = new[]
                        {
                            new { type = "Strength", order = 0, reps = 5, weight = 100, weightUnit = "Kg" },
                            new { type = "Strength", order = 1, reps = 5, weight = 100, weightUnit = "Kg" },
                        },
                    },
                },
            });
            created.EnsureSuccessStatusCode();
            var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
            var seconds = Enumerable.Range(0, 61).Select(i => i * 10).ToList();
            var bpm = seconds.Select(s => s switch { 100 => 150, 400 => 160, 90 or 110 => 120, 390 or 410 => 125, _ => 90 }).ToList();
            await Save(factory, async ctx =>
            {
                var log = (await new LoggedWorkoutRepository(ctx).ById(new LoggedWorkoutId(id))).Value;
                log.AttachActivity(WorkoutActivity.Create("google-health", $"mcp-{id:N}", started, 600, 110, null));
                await new LoggedWorkoutRepository(ctx).Save(log);
                await new HeartRateDayRepository(ctx).Save(HeartRateDay.Create(me, new DateOnly(2018, 5, 14), HealthDataSource.GoogleHealth,
                    HeartRateSamples.Create(seconds.Select(s => 36000 + s).ToList(), bpm)));
            });

            var guessed = await Run(reader, "get_workout_heart_rate", new { id });

            Assert.Equal(160, guessed.GetProperty("maxBpm").GetInt32());
            Assert.Equal(3, guessed.GetProperty("curve").GetArrayLength());
            Assert.False(guessed.GetProperty("confirmed").GetBoolean());
            var sets = guessed.GetProperty("sets").EnumerateArray().ToList();
            Assert.Equal([150, 160], sets.Select(s => s.GetProperty("peakBpm").GetInt32()));
            Assert.Equal([114, 118], sets.Select(s => s.GetProperty("avgBpm").GetInt32()));

            var refused = await Call(reader, "tools/call", new { name = "confirm_set_heart_rate_peaks", arguments = new { id } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            var confirmed = await Run(writer, "confirm_set_heart_rate_peaks", new { id });

            Assert.True(confirmed.GetProperty("confirmed").GetBoolean());
            Assert.Equal([100, 400], confirmed.GetProperty("sets").EnumerateArray().Select(s => s.GetProperty("second").GetInt32()));
            var saved = await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");
            Assert.Equal(2, saved.GetProperty("recording").GetProperty("peaks").GetArrayLength());
        }
        finally
        {
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { ["setHeartRate"] = false } }));
        }
    }

    [SkippableFact]
    public async Task Zones_set_from_a_max_heart_rate_are_the_ones_in_use_and_reset_goes_back_to_automatic()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        using var reader = await WithToken(factory, session, "read");

        var set = await Run(writer, "set_heart_rate_zones", new { method = "MaxHr", maxHr = 190 });

        Assert.Equal("MaxHr", set.GetProperty("zones").GetProperty("method").GetString());
        Assert.Equal(190, set.GetProperty("zones").GetProperty("maxHr").GetInt32());
        var shown = await Run(reader, "get_heart_rate_zones", new { });
        Assert.Equal(190, shown.GetProperty("zones").GetProperty("maxHr").GetInt32());
        Assert.Equal(4, shown.GetProperty("zones").GetProperty("upperBounds").GetArrayLength());
        // Training load reads the user's zones: the app serves the same figures.
        var inApp = await session.GetFromJsonAsync<JsonElement>("/api/users/me/heart-rate-zones");
        Assert.Equal(190, inApp.GetProperty("zones").GetProperty("maxHr").GetInt32());
        var bad = await Call(writer, "tools/call", new { name = "set_heart_rate_zones", arguments = new { method = "Lthr" } });
        Assert.True(bad.GetProperty("isError").GetBoolean());
        Assert.True((await Call(reader, "tools/call", new { name = "set_heart_rate_zones", arguments = new { method = "MaxHr", maxHr = 150 } })).GetProperty("isError").GetBoolean());

        var reset = await Run(writer, "reset_heart_rate_zones", new { });

        Assert.Equal("Automatic", reset.GetProperty("zones").GetProperty("method").GetString());
    }

    [SkippableFact]
    public async Task The_vo2_max_comes_with_its_state()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var vo2 = await Run(reader, "get_vo2_max", new { today = "2018-06-01" });

        Assert.True(vo2.GetProperty("enabled").GetBoolean());
    }

    [SkippableTheory]
    [InlineData("get_sleep_night", "modules", "healthData")]
    [InlineData("get_heart_rate_day", "modules", "healthData")]
    [InlineData("get_workout_heart_rate", "modules", "healthData")]
    [InlineData("get_heart_rate_zones", "modules", "healthData")]
    [InlineData("set_heart_rate_zones", "modules", "healthData")]
    [InlineData("reset_heart_rate_zones", "modules", "healthData")]
    [InlineData("get_vo2_max", "modules", "healthData")]
    [InlineData("get_vo2_max", "feedback", "vo2MaxEstimate")]
    [InlineData("confirm_set_heart_rate_peaks", "modules", "healthData")]
    public async Task With_its_setting_off_the_tool_is_not_listed_and_is_refused(string tool, string group, string setting)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        // Heart rate per set is off by default: turn it on to see the module switch hide the tool on its own.
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { ["setHeartRate"] = true } }));
        Assert.Contains(tool, Names(await Tools(writer)));
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new Dictionary<string, object> { [group] = new Dictionary<string, bool> { [setting] = false } }));
        try
        {
            Assert.DoesNotContain(tool, Names(await Tools(writer)));
            var refused = await Call(writer, "tools/call", new { name = tool, arguments = new { id = Guid.NewGuid(), method = "Automatic" } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            Assert.Contains("turned off", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
        finally
        {
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new Dictionary<string, object> { [group] = new Dictionary<string, bool> { [setting] = true } }));
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { ["setHeartRate"] = false } }));
        }
    }

    [SkippableFact]
    public async Task With_heart_rate_per_set_off_the_per_set_part_is_left_out_and_confirming_is_hidden()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { ["setHeartRate"] = false } }));

        Assert.DoesNotContain("confirm_set_heart_rate_peaks", Names(await Tools(writer)));
        Assert.Contains("get_workout_heart_rate", Names(await Tools(writer)));
    }
}
