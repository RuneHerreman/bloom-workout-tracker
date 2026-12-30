using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>An account starts with only an email and a password: every screen's data has to cope with the rest being unknown.</summary>
[Collection(PostgresCollection.Name)]
public class NewAccountApiTests(PostgresFixture db)
{
    private static readonly string[] Screens =
    [
        "users/me", "users/me/preferences", "users/me/heart-rate-zones", "leaderboard", "goals", "body", "body/noise", "logs?tracks=false", "logs/pr", "logs/volume",
        "templates", "templates/up-next", "programs/", "activity-inbox", "injuries/", "sick-periods/", "training-load", "cardio-fuel/",
        "health", "health/active-minutes", "health/readiness", "health/session-readiness", "health/sleep-timing",
        "insights/overview", "insights/vo2-max-estimate", "insights/training", "insights/exercises", "insights/muscles", "insights/associations",
        "predictions/races", "predictions/critical-speed", "review/period", "routes/polylines", "routes/best-efforts",
        "food/foods", "food/days", "food/recent", "food/next-meal", "food/usual-meals", "food/expenditure", "food/energy-balance",
        "food/nutrients/summary", "food/nutrient-targets", "food/saved-meals", "food/protein", "food/targets", "food/check-in",
        "strava/status", "google-health/status", "intervals-icu/status",
    ];

    [SkippableFact]
    public async Task Every_screen_loads_for_someone_who_only_gave_an_email_and_a_password()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignUp(factory);
        var today = DateTime.UtcNow.Date;
        var query = $"?today={today:yyyy-MM-dd}&date={today:yyyy-MM-dd}&from={today.AddDays(-6):yyyy-MM-dd}&to={today:yyyy-MM-dd}&year={today.Year}&month={today.Month}&at={Uri.EscapeDataString(DateTimeOffset.UtcNow.ToString("O"))}";

        var failed = new List<string>();
        foreach (var screen in Screens)
        {
            var response = await client.GetAsync(screen.Contains('?') ? $"/api/{screen}" : $"/api/{screen}{query}");
            if (!response.IsSuccessStatusCode)
                failed.Add($"{(int)response.StatusCode} {screen}: {await response.Content.ReadAsStringAsync()}");
        }

        Assert.Empty(failed);
    }

    [SkippableFact]
    public async Task The_first_workout_and_meal_can_be_logged_and_the_leaderboard_waits_for_a_username()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignUp(factory);
        var me = await client.GetFromJsonAsync<JsonElement>("/api/users/me");
        Assert.Equal(JsonValueKind.Null, me.GetProperty("weight").ValueKind);
        Assert.Equal(JsonValueKind.Null, me.GetProperty("birthDate").ValueKind);

        var exercises = await client.GetFromJsonAsync<JsonElement>("/api/exercises?name=Squat");
        var squat = exercises.EnumerateArray().First().GetProperty("id").GetGuid();
        var logged = await client.PostAsJsonAsync("/api/logs", new
        {
            name = "First one",
            loggedAt = DateTime.UtcNow,
            exercises = new[] { new { exerciseId = squat, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 60, weightUnit = "Kg" } } } },
        });
        Assert.True(logged.IsSuccessStatusCode, await logged.Content.ReadAsStringAsync());

        var join = new { privacy = new { showOnLeaderboard = true } };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PatchAsJsonAsync("/api/users/me/preferences", join)).StatusCode);
        (await client.PutAsJsonAsync("/api/users/me", new { email = me.GetProperty("email").GetString(), username = $"new{Guid.NewGuid():N}"[..20], activeDays = 3 })).EnsureSuccessStatusCode();
        (await client.PatchAsJsonAsync("/api/users/me/preferences", join)).EnsureSuccessStatusCode();
    }

    private static async Task<HttpClient> SignUp(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var account = new { email = $"new-{Guid.NewGuid():N}@example.com", password = "long-enough-password" };
        (await client.PostAsJsonAsync("/api/users/register", account)).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/users/login", account)).EnsureSuccessStatusCode();
        return client;
    }
}
