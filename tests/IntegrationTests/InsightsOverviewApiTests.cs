using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The Insights index in one call (#171) over HTTP, against real Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class InsightsOverviewApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task The_overview_needs_a_login_and_a_day_and_leaves_out_what_is_switched_off()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        const string url = "/api/insights/overview";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"{url}?today=2026-12-10")).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(url)).StatusCode);

        var on = await client.GetFromJsonAsync<JsonElement>($"{url}?today=2026-12-10");
        Assert.Equal(7, on.GetProperty("food").GetProperty("days").GetArrayLength());
        Assert.Equal(7, on.GetProperty("health").GetProperty("sleepMin").GetArrayLength());
        Assert.Equal(JsonValueKind.Array, on.GetProperty("training").GetProperty("weeks").ValueKind);
        Assert.Equal(JsonValueKind.Object, on.GetProperty("body").ValueKind);

        (await client.PatchAsJsonAsync("/api/users/me/preferences",
            new { modules = new { nutrition = false, healthData = false, cardio = false, trainingScience = false } })).EnsureSuccessStatusCode();
        var off = await client.GetFromJsonAsync<JsonElement>($"{url}?today=2026-12-10");
        foreach (var section in (string[])["food", "expenditure", "health", "cardio", "loadFitness"])
            Assert.Equal(JsonValueKind.Null, off.GetProperty(section).ValueKind);
        Assert.Equal(JsonValueKind.Object, off.GetProperty("training").ValueKind);

        // The seeded user is shared with the other test classes.
        (await client.PatchAsJsonAsync("/api/users/me/preferences",
            new { modules = new { nutrition = true, healthData = true, cardio = true, trainingScience = true } })).EnsureSuccessStatusCode();
    }
}
