using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>What an assistant logs without a date goes on the user's own day (#366), which around midnight isn't the server's.</summary>
[Collection(PostgresCollection.Name)]
public class McpLocalDayTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    [SkippableTheory]
    [InlineData("Etc/GMT-14")] // 14 hours ahead: from 10:00 UTC it is tomorrow there
    [InlineData("Etc/GMT+12")] // 12 hours behind: until 12:00 UTC it is yesterday there; so at any time one of the two is on another day
    public async Task Without_a_date_it_is_the_users_day(string timeZone)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        session.DefaultRequestHeaders.Add("X-Time-Zone", timeZone);
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        using var assistant = await WithToken(factory, session, "read", "write");
        var local = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, timeZone).ToString("yyyy-MM-dd");

        await Run(assistant, "log_food", new { items = new[] { new { name = "Midnight snack", kcal = 200, proteinG = 5, carbsG = 20, fatG = 10 } } });
        var day = await session.GetFromJsonAsync<JsonElement>($"/api/food/days/{local}");
        Assert.Equal("Midnight snack", Assert.Single(day.GetProperty("entries").EnumerateArray()).GetProperty("name").GetString());

        var today = await Call(assistant, "resources/read", new { uri = "bloom://today" });
        Assert.Equal(local, JsonElement.Parse(today.GetProperty("contents")[0].GetProperty("text").GetString()!).GetProperty("date").GetString());

        // A workout of just now is today's, so a set more goes on it.
        var workout = await Run(assistant, "log_workout", new { exercises = new[] { Bench(5) } });
        var more = await Run(assistant, "log_sets", new { exercises = new[] { Bench(6) } });
        Assert.Equal(workout.GetProperty("workoutId").GetGuid(), more.GetProperty("workoutId").GetGuid());
        Assert.Equal(2, more.GetProperty("setsInWorkout").GetInt32());
    }

    private static object Bench(int reps) => new { exercise = "Bench Press", sets = new[] { new { reps, weight = 60 } } };
}
