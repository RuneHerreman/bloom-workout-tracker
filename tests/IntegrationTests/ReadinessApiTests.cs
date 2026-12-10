using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Readiness over HTTP (#88).</summary>
[Collection(PostgresCollection.Name)]
public class ReadinessApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Readiness_names_its_three_signals_and_needs_a_date()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/health/readiness?date=2026-12-10")).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        var body = await client.GetFromJsonAsync<JsonElement>("/api/health/readiness?date=1999-12-10");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/health/readiness")).StatusCode);

        var readiness = body.GetProperty("readiness");
        Assert.Equal("NoData", readiness.GetProperty("state").GetString());
        Assert.Equal(["Hrv", "RestingHr", "Sleep"], readiness.GetProperty("signals").EnumerateArray().Select(s => s.GetProperty("signal").GetString()));
    }
}
