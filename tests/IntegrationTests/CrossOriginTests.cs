using System.Net;
using Microsoft.AspNetCore.Hosting;

namespace IntegrationTests;

/// <summary>Which other sites may use someone's session (#382).</summary>
[Collection(PostgresCollection.Name)]
public class CrossOriginTests(PostgresFixture db)
{
    private const string Localhost = "http://localhost:5173";

    private static async Task<string?> AllowedFor(HttpClient client, string origin)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/health");
        request.Headers.TryAddWithoutValidation("Origin", origin);
        var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return response.Headers.TryGetValues("Access-Control-Allow-Origin", out var allowed) ? allowed.Single() : null;
    }

    [SkippableFact]
    public async Task In_production_only_what_the_settings_name()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, b => b.UseEnvironment("Production").UseSetting("AllowedOrigins:0", "https://app.example.com/"));
        using var client = factory.NewClient();

        Assert.Null(await AllowedFor(client, Localhost));
        Assert.Null(await AllowedFor(client, "null"));
        Assert.Null(await AllowedFor(client, "https://elsewhere.example.com"));
        Assert.Equal("https://app.example.com", await AllowedFor(client, "https://app.example.com"));
    }

    [SkippableFact]
    public async Task In_development_the_dev_server_on_this_machine_too()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        Assert.Equal(Localhost, await AllowedFor(client, Localhost));
        Assert.Null(await AllowedFor(client, "null"));
        Assert.Null(await AllowedFor(client, "https://localhost.example.com"));
    }
}
