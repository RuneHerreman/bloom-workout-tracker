using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;

namespace IntegrationTests;

/// <summary>Whoever runs Bloom can close sign-up with App:RegistrationOpen (#363), through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class RegistrationApiTests(PostgresFixture db)
{
    private static object Account(string email) => new { email, password = "long-enough" };

    [SkippableFact]
    public async Task Closed_sign_up_makes_no_account_and_existing_ones_still_sign_in()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, builder => builder.UseSetting("App:RegistrationOpen", "false"));
        using var client = factory.NewClient();
        var email = $"closed-{Guid.NewGuid():N}@example.com";

        Assert.Equal("""{"open":false}""", await client.GetStringAsync("/api/users/register"));
        var refused = await client.PostAsJsonAsync("/api/users/register", Account(email));

        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Contains("Sign-up is closed on this Bloom.", await refused.Content.ReadAsStringAsync());
        Assert.False(refused.Headers.Contains("Set-Cookie"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/users/login", Account(email))).StatusCode);

        var existing = await client.PostAsJsonAsync("/api/users/login", new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        Assert.True(existing.IsSuccessStatusCode);
    }

    [SkippableFact]
    public async Task Sign_up_is_open_without_a_setting()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        Assert.Equal("""{"open":true}""", await client.GetStringAsync("/api/users/register"));
        var made = await client.PostAsJsonAsync("/api/users/register", Account($"open-{Guid.NewGuid():N}@example.com"));

        Assert.Equal(HttpStatusCode.NoContent, made.StatusCode);
    }
}
