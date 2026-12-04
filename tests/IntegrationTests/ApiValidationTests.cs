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

    [SkippableFact]
    public async Task Preferences_patch_changes_given_settings_and_rejects_unknown_ones()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();

        var ok = await client.PatchAsJsonAsync("/api/users/me/preferences",
            new { modules = new { nutrition = false }, prompts = new { sessionRpe = "Never" } });
        var unknownSetting = await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { teleport = true } });
        var unknownGroup = await client.PatchAsJsonAsync("/api/users/me/preferences", new { gadgets = new { } });
        var badEnum = await client.PatchAsJsonAsync("/api/users/me/preferences", new { prompts = new { sessionRpe = "Sometimes" } });
        var current = await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/users/me/preferences");
        await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true }, prompts = new { sessionRpe = "Always" } });

        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, unknownSetting.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, unknownGroup.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badEnum.StatusCode);
        Assert.False(current.GetProperty("modules").GetProperty("nutrition").GetBoolean());
        Assert.True(current.GetProperty("modules").GetProperty("cardio").GetBoolean());
        Assert.Equal("Never", current.GetProperty("prompts").GetProperty("sessionRpe").GetString());
    }
}
