using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>A MacroFactor export imported over HTTP and Postgres, re-imported and undone (#68).</summary>
[Collection(PostgresCollection.Name)]
public class MacroFactorImportApiTests(PostgresFixture db)
{
    private static async Task<HttpClient> LoggedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static object Entry(string name, int kcal, string at, decimal? grams = null, string? serving = null, decimal? count = null) =>
        new { name, loggedAt = at, kcal, proteinG = 10, carbsG = 20, fatG = 5, fibreG = 1.5, grams, servingName = serving, servingCount = count };

    [SkippableFact]
    public async Task An_export_is_stored_a_newer_one_updates_it_and_undo_removes_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        var first = await Json(await client.PostAsJsonAsync("/api/food/import/macrofactor", new
        {
            fileName = "MacroFactor-20230702.xlsx",
            food = new[]
            {
                new { date = "2023-07-01", entries = new[] { Entry("Skyr", 291, "2023-07-01T06:25:00Z", 470), Entry("Granola", 140, "2023-07-01T06:25:00Z", 30, "serving", 2) } },
            },
            weights = new[] { new { date = "2023-07-01", weightKg = 80.4 } },
            expenditure = new[] { new { date = "2023-07-01", kcal = 2279 } },
        }));
        Assert.Equal(1, first.GetProperty("foodDays").GetProperty("added").GetInt32());
        Assert.Equal(2, first.GetProperty("foodEntries").GetInt32());

        var day = await Json(await client.GetAsync("/api/food/days/2023-07-01"));
        var granola = day.GetProperty("entries").EnumerateArray().Single(e => e.GetProperty("name").GetString() == "Granola");
        Assert.True(granola.GetProperty("imported").GetBoolean());
        Assert.Equal("serving", granola.GetProperty("servingName").GetString());
        Assert.Equal(30m, granola.GetProperty("grams").GetDecimal());
        Assert.Equal(431m, day.GetProperty("totals").GetProperty("kcal").GetDecimal());

        // A newer export: the same day again (now with lunch) and the next day.
        var second = await Json(await client.PostAsJsonAsync("/api/food/import/macrofactor", new
        {
            fileName = "MacroFactor-20230703.xlsx",
            food = new[]
            {
                new { date = "2023-07-01", entries = new[] { Entry("Skyr", 291, "2023-07-01T06:25:00Z", 470), Entry("Granola", 140, "2023-07-01T06:25:00Z", 30), Entry("Penne", 429, "2023-07-01T10:03:00Z", 120) } },
                new { date = "2023-07-02", entries = new[] { Entry("Toast", 250, "2023-07-02T07:00:00Z") } },
            },
            weights = new[] { new { date = "2023-07-01", weightKg = 80.2 }, new { date = "2023-07-02", weightKg = 80.0 } },
        }));
        Assert.Equal(1, second.GetProperty("foodDays").GetProperty("updated").GetInt32());
        Assert.Equal(1, second.GetProperty("weights").GetProperty("updated").GetInt32());
        day = await Json(await client.GetAsync("/api/food/days/2023-07-01"));
        Assert.Equal(3, day.GetProperty("entries").GetArrayLength());
        var body = await Json(await client.GetAsync("/api/body"));
        Assert.Equal(2, body.EnumerateArray().Count(e => e.GetProperty("date").GetString()!.StartsWith("2023-07-0", StringComparison.Ordinal)));

        var history = await Json(await client.GetAsync("/api/logs/imports"));
        var latest = history.EnumerateArray().First();
        Assert.Equal(2, latest.GetProperty("foodDays").GetInt32());

        var batchId = second.GetProperty("batchId").GetString();
        (await client.PostAsync($"/api/logs/imports/{batchId}/undo", null)).EnsureSuccessStatusCode();
        day = await Json(await client.GetAsync("/api/food/days/2023-07-01"));
        Assert.Equal(0, day.GetProperty("entries").GetArrayLength());
    }

    [SkippableFact]
    public async Task With_nutrition_off_the_import_is_refused()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        var refused = await client.PostAsJsonAsync("/api/food/import/macrofactor", new
        {
            food = new[] { new { date = "2023-07-01", entries = new[] { Entry("Skyr", 291, "2023-07-01T06:25:00Z") } } },
        });
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(0, (await Json(await client.GetAsync("/api/food/days/2023-07-01"))).GetProperty("entries").GetArrayLength());
    }
}
