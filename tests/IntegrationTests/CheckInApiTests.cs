using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The nutrition goal and weekly check-in over HTTP and Postgres (#111).</summary>
[Collection(PostgresCollection.Name)]
public class CheckInApiTests(PostgresFixture db)
{
    private static async Task<HttpClient> LoggedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [SkippableFact]
    public async Task Set_a_goal_check_in_now_and_accept_from_today_while_earlier_days_keep_their_targets()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);
        await Json(await client.PutAsJsonAsync("/api/food/targets",
            new { kcal = 2400, proteinG = 170, carbsG = 260, fatG = 75, from = "2023-07-01" }));

        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/food/check-in?today=2023-07-10", null)).StatusCode);
        var goal = await Json(await client.PutAsJsonAsync("/api/food/goal",
            new { goal = "Lose", ratePct = 0.5, proteinPerKg = 2.2, split = "Balanced", checkInDay = "Monday" }));
        Assert.Equal("Lose", goal.GetProperty("goal").GetString());

        var checkIn = await Json(await client.PostAsync("/api/food/check-in?today=2023-07-10", null));
        Assert.Equal("2023-07-10", checkIn.GetProperty("weekStart").GetString());
        Assert.Equal(2400, checkIn.GetProperty("previousKcal").GetInt32());
        var shown = await Json(await client.GetAsync("/api/food/check-in"));
        Assert.True(shown.GetProperty("enabled").GetBoolean());
        Assert.Equal(checkIn.GetProperty("id").GetString(), shown.GetProperty("checkIn").GetProperty("id").GetString());

        var id = checkIn.GetProperty("id").GetString();
        var targets = await Json(await client.PostAsJsonAsync($"/api/food/check-ins/{id}/accept", new { from = "2023-07-10" }));
        Assert.Equal(checkIn.GetProperty("kcal").GetInt32(), targets.GetProperty("kcal").GetInt32());

        var before = await Json(await client.GetAsync("/api/food/targets?date=2023-07-09"));
        var after = await Json(await client.GetAsync("/api/food/targets?date=2023-07-10"));
        Assert.Equal(2400, before.GetProperty("targets").GetProperty("kcal").GetInt32());
        Assert.Equal(checkIn.GetProperty("kcal").GetInt32(), after.GetProperty("targets").GetProperty("kcal").GetInt32());
        Assert.Equal(HttpStatusCode.Conflict,
            (await client.PostAsJsonAsync($"/api/food/check-ins/{id}/accept", new { from = "2023-07-10" })).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(await client.GetAsync("/api/food/check-in"))).GetProperty("checkIn").ValueKind);
    }

    [SkippableFact]
    public async Task Bad_goals_are_refused_and_switched_off_it_is_hidden()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/food/goal",
            new { goal = "Lose", ratePct = 5, proteinPerKg = 2.2, split = "Balanced", checkInDay = "Monday" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/food/goal",
            new { goal = "Shrink", ratePct = 0.5, proteinPerKg = 2.2, split = "Balanced", checkInDay = "Monday" })).StatusCode);

        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { weeklyCheckIn = false } })).EnsureSuccessStatusCode();
        var off = await Json(await client.GetAsync("/api/food/check-in"));
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { weeklyCheckIn = true } })).EnsureSuccessStatusCode();

        Assert.False(off.GetProperty("enabled").GetBoolean());
        Assert.Equal(JsonValueKind.Null, off.GetProperty("goal").ValueKind);
    }
}
