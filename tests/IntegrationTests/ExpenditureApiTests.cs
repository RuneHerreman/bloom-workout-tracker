using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The expenditure estimate over HTTP and Postgres (#110).</summary>
[Collection(PostgresCollection.Name)]
public class ExpenditureApiTests(PostgresFixture db)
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

    [SkippableFact]
    public async Task A_few_days_of_food_give_the_formula_estimate_and_what_it_needs()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        // In May: the MacroFactor import test leaves an imported estimate on 1 July for this user (#127).
        using var client = await LoggedIn(factory);
        await Json(await client.PostAsJsonAsync("/api/food/days/2023-05-01/entries",
            new { name = "Lunch", nutrients = new { kcal = 700, proteinG = 30, carbsG = 80, fatG = 20 } }));

        var e = (await Json(await client.GetAsync("/api/food/expenditure?today=2023-05-07&weeks=4"))).GetProperty("expenditure");

        Assert.Equal("Formula", e.GetProperty("quality").GetString());
        Assert.Equal("needs a week of logging", e.GetProperty("reason").GetString());
        Assert.Equal(e.GetProperty("formulaKcal").GetInt32(), e.GetProperty("kcal").GetInt32());
        Assert.Equal(4, e.GetProperty("weeks").GetArrayLength());
        var thisWeek = e.GetProperty("weeks")[3];
        Assert.Equal("2023-05-01", thisWeek.GetProperty("weekStart").GetString());
        Assert.Equal(700, thisWeek.GetProperty("intakeKcal").GetInt32());
    }

    [SkippableFact]
    public async Task Switched_off_it_is_null_and_bad_input_is_refused()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/food/expenditure?today=2023-07-09&weeks=0")).StatusCode);
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = false } })).EnsureSuccessStatusCode();
        var off = await Json(await client.GetAsync("/api/food/expenditure?today=2023-07-09"));
        (await client.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = true } })).EnsureSuccessStatusCode();

        Assert.Equal(JsonValueKind.Null, off.GetProperty("expenditure").ValueKind);
    }
}
