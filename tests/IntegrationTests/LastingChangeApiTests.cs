using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Lasting changes (#397) through the real HTTP pipeline and Postgres, with the setting that turns them off.</summary>
[Collection(PostgresCollection.Name)]
public class LastingChangeApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task A_level_that_moved_is_reported_until_the_setting_is_off()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        // Long ago, so no other test's measurements are near.
        var start = new DateOnly(2019, 1, 1);
        var since = start.AddDays(50);
        (await client.PostAsJsonAsync("/api/ingest/heart", Enumerable.Range(0, 90).Select(i => new
        {
            source = "Garmin",
            externalId = $"lasting-{i}",
            date = start.AddDays(i),
            restingHr = (i < 50 ? 60 : 52) + (i % 3) - 1,
        }))).EnsureSuccessStatusCode();
        var path = $"/api/health/lasting-change?metric=RestingHr&from={start:yyyy-MM-dd}&to={start.AddDays(89):yyyy-MM-dd}";

        var change = (await client.GetFromJsonAsync<JsonElement>(path)).GetProperty("change");
        Assert.Equal(since.ToString("yyyy-MM-dd"), change.GetProperty("since").GetString());
        Assert.True(change.GetProperty("before").GetDouble() > change.GetProperty("after").GetDouble());

        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { lastingChanges = false } })).EnsureSuccessStatusCode();
        Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>(path)).GetProperty("change").ValueKind);
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { lastingChanges = true } })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(path.Replace("RestingHr", "Weight"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(path.Replace("RestingHr", "99"))).StatusCode);
    }
}
