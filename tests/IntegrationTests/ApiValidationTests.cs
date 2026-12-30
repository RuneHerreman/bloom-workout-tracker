using System.Globalization;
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
    public async Task Session_rpe_outside_0_to_10_is_rejected_and_a_valid_one_is_stored()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();

        var exerciseId = Guid.NewGuid();
        object Body(int? rpe) => new
        {
            name = "RPE test",
            exercises = new[] { new { exerciseId, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 50m, weightUnit = "Kg" } } } },
            sessionRpe = rpe,
        };

        var tooHigh = await client.PostAsJsonAsync("/api/logs", Body(11));
        var negative = await client.PostAsJsonAsync("/api/logs", Body(-1));
        var ok = await client.PostAsJsonAsync("/api/logs", Body(8));
        ok.EnsureSuccessStatusCode();
        var id = (await ok.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
        var rateBad = await client.PutAsJsonAsync($"/api/logs/{id}/session-rpe", new { sessionRpe = 11 });
        var rateOk = await client.PutAsJsonAsync($"/api/logs/{id}/session-rpe", new { sessionRpe = 4 });
        var rated = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/logs/{id}");
        var clear = await client.PutAsJsonAsync($"/api/logs/{id}/session-rpe", new { sessionRpe = (int?)null });
        var cleared = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/logs/{id}");
        await client.DeleteAsync($"/api/logs/{id}");

        Assert.Equal(HttpStatusCode.BadRequest, tooHigh.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, negative.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, rateBad.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, rateOk.StatusCode);
        Assert.Equal(4, rated.GetProperty("sessionRpe").GetInt32());
        Assert.Equal(HttpStatusCode.NoContent, clear.StatusCode);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, cleared.GetProperty("sessionRpe").ValueKind);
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

    [SkippableFact]
    public async Task Access_token_requests_need_a_name_a_scope_and_a_sane_lifetime()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        const string url = "/api/users/me/access-tokens";

        var noName = await client.PostAsJsonAsync(url, new { name = "", scopes = new[] { "read" } });
        var longName = await client.PostAsJsonAsync(url, new { name = new string('x', 65), scopes = new[] { "read" } });
        var noScopes = await client.PostAsJsonAsync(url, new { name = "x", scopes = Array.Empty<string>() });
        var unknownScope = await client.PostAsJsonAsync(url, new { name = "x", scopes = new[] { "admin" } });
        var zeroDays = await client.PostAsJsonAsync(url, new { name = "x", scopes = new[] { "read" }, expiresInDays = 0 });
        var tooLong = await client.PostAsJsonAsync(url, new { name = "x", scopes = new[] { "read" }, expiresInDays = 3651 });

        Assert.Equal(HttpStatusCode.BadRequest, noName.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, longName.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, noScopes.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, unknownScope.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, zeroDays.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
    }

    [SkippableFact]
    public async Task Ingest_rejects_a_missing_malformed_or_oversized_batch()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();

        var tooMany = Enumerable.Range(0, Bloom.Application.Health.HealthIngestLimits.MaxRecords + 1)
            .Select(i => new { externalId = $"v-{i}", date = "2020-01-01", steps = 1 })
            .ToArray();

        var oversized = await client.PostAsJsonAsync("/api/ingest/daily-activity", tooMany);
        var notAnArray = await client.PostAsJsonAsync("/api/ingest/daily-activity", new { steps = 1 });
        var noBody = await client.PostAsync("/api/ingest/heart", new StringContent("", System.Text.Encoding.UTF8, "application/json"));
        var badDate = await client.PostAsJsonAsync("/api/ingest/body", new[] { new { date = "yesterday", weightKg = 80 } });
        var empty = await client.PostAsJsonAsync("/api/ingest/sleep", Array.Empty<object>());

        Assert.Equal(HttpStatusCode.BadRequest, oversized.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, notAnArray.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, noBody.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badDate.StatusCode);
        Assert.Equal(HttpStatusCode.OK, empty.StatusCode);
    }

    [SkippableFact]
    public async Task Health_data_needs_a_valid_date_range()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();

        var ok = await client.GetAsync("/api/health?from=2020-01-01&to=2020-03-01");
        var missing = await client.GetAsync("/api/health?from=2020-01-01");
        var malformed = await client.GetAsync("/api/health?from=soon&to=2020-03-01");
        var backwards = await client.GetAsync("/api/health?from=2020-03-01&to=2020-01-01");

        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, backwards.StatusCode);
    }

    [SkippableFact]
    public async Task Weight_bounds_hold_under_a_decimal_comma_culture()
    {
        db.SkipIfUnavailable();
        // #124: RangeAttribute parsed its "0.1" bound with the current culture, so on a machine set to nl-BE
        // (or macOS en_BE) every registration failed with "0.1 is not a valid value for Decimal".
        var (culture, uiCulture) = (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture);
        var (defaultCulture, defaultUiCulture) = (CultureInfo.DefaultThreadCurrentCulture, CultureInfo.DefaultThreadCurrentUICulture);
        var belgian = CultureInfo.GetCultureInfo("nl-BE");
        CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = belgian;
        CultureInfo.DefaultThreadCurrentCulture = CultureInfo.DefaultThreadCurrentUICulture = belgian;
        try
        {
            await using var factory = new BloomApiFactory(db);
            using var client = factory.NewClient();
            var email = $"culture-{Guid.NewGuid():N}@example.com";
            var password = "long-enough-password";
            (await client.PostAsJsonAsync("/api/users/register", new { email, password })).EnsureSuccessStatusCode();
            (await client.PostAsJsonAsync("/api/users/login", new { email, password })).EnsureSuccessStatusCode();
            // Only what someone filled in: the rest of a profile stays unknown.
            object Body(decimal weight) => new { email, weight, activeDays = 3 };

            var ok = await client.PutAsJsonAsync("/api/users/me", Body(80.5m));
            var tooLight = await client.PutAsJsonAsync("/api/users/me", Body(0m));
            var tooHeavy = await client.PutAsJsonAsync("/api/users/me", Body(501m));

            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, tooLight.StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, tooHeavy.StatusCode);
        }
        finally
        {
            (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture) = (culture, uiCulture);
            (CultureInfo.DefaultThreadCurrentCulture, CultureInfo.DefaultThreadCurrentUICulture) = (defaultCulture, defaultUiCulture);
        }
    }
}
