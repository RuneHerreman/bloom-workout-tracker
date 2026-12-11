using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Predictions (#92) over HTTP.</summary>
[Collection(PostgresCollection.Name)]
public class PredictionsApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Predictions_need_a_login_and_a_day_and_are_null_without_history()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var lift = $"/api/predictions/lifts/{Guid.NewGuid()}";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/predictions/races?today=2026-12-10")).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/predictions/races")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(lift)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"{lift}?today=0001-01-01")).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>("/api/predictions/races?today=1999-12-10")).GetProperty("predictions").ValueKind);
        Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>($"{lift}?today=2026-12-10")).GetProperty("prediction").ValueKind);
    }
}
