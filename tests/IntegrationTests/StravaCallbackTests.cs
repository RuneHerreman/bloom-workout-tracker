using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace IntegrationTests;

/// <summary>Coming back from Strava's own page.</summary>
[Collection(PostgresCollection.Name)]
public class StravaCallbackTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Cancelling_there_returns_to_connected_apps_with_nothing_connected()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, b => b.UseSetting("Strava:FrontendUrl", "https://bloom.test/"));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        (await client.PostAsJsonAsync("/api/users/register", new { email = $"cancel-{Guid.NewGuid():N}@example.com", password = "long-enough" })).EnsureSuccessStatusCode();

        // What Strava sends: no code.
        var response = await client.GetAsync("/api/strava/callback?state=anything&error=access_denied");

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal("https://bloom.test/profile/apps?strava=denied", response.Headers.Location!.ToString());
        Assert.False((await client.GetFromJsonAsync<JsonElement>("/api/strava/status")).GetProperty("connected").GetBoolean());
    }
}
