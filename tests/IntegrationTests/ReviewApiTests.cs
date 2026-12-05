using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The weekly review endpoint (#81) through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class ReviewApiTests(PostgresFixture db)
{
    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        return client;
    }

    [SkippableFact]
    public async Task A_period_comes_back_with_the_current_previous_and_average_figures()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);

        var response = await client.GetAsync("/api/review/period?from=2026-03-09&to=2026-03-15");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(7, body.GetProperty("days").GetInt32());
        foreach (var key in new[] { "current", "previous", "average" })
            Assert.True(body.GetProperty(key).TryGetProperty("setsByMuscleGroup", out _), key);
        Assert.Equal(JsonValueKind.Array, body.GetProperty("prs").ValueKind);
    }

    [SkippableFact]
    public async Task A_backwards_period_is_a_bad_request_and_anonymous_calls_are_refused()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/review/period?from=2026-03-15&to=2026-03-09")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/review/period?to=2026-03-09")).StatusCode);
        using var anonymous = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/review/period?from=2026-03-09&to=2026-03-15")).StatusCode);
    }
}
