using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The insight engine (#90) over HTTP.</summary>
[Collection(PostgresCollection.Name)]
public class AssociationsApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Associations_need_a_login_and_a_day_and_say_when_there_is_not_enough_data()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        const string url = "/api/insights/associations";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"{url}?today=2026-12-10")).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"{url}?today=0001-01-01")).StatusCode);
        // Long before anything was logged.
        var r = (await client.GetFromJsonAsync<JsonElement>($"{url}?today=2000-06-01")).GetProperty("associations");
        Assert.Equal("NotEnoughData", r.GetProperty("state").GetString());
        Assert.Equal(20, r.GetProperty("neededDays").GetInt32());
        Assert.Equal(0, r.GetProperty("insights").GetArrayLength());
    }
}
