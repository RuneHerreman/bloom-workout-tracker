using System.Net;
using System.Net.Http.Json;

namespace IntegrationTests;

/// <summary>Request validation (AddValidation + DataAnnotations) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class ApiValidationTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task AsParameters_query_validation_rejects_out_of_range_values()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();

        var ok = await client.GetAsync("/api/logs/volume?fromYear=2024&fromMonth=1");
        var bad = await client.GetAsync("/api/logs/volume?fromYear=2024&fromMonth=13");

        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }
}
