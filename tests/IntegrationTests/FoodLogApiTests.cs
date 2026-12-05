using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>The food log over HTTP (#107): logging, offline replays by client id, and validation.</summary>
[Collection(PostgresCollection.Name)]
public class FoodLogApiTests(PostgresFixture db)
{
    private static async Task<HttpClient> LoggedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    [SkippableFact]
    public async Task A_food_is_logged_once_per_client_id_and_the_day_adds_it_up()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);
        var date = "2026-12-01";

        var created = await client.PostAsJsonAsync("/api/food/foods", new
        {
            name = $"Bread {Guid.NewGuid():N}",
            per100G = new { kcal = 250, proteinG = 10, carbsG = 40, fatG = 4 },
            servings = new[] { new { name = "slice", grams = 30 } },
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var foodId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        var clientId = Guid.NewGuid();
        var entry = new { meal = "Breakfast", clientId, foodId, grams = 60, servingName = "slice", servingCount = 2 };
        var first = await client.PostAsJsonAsync($"/api/food/days/{date}/entries", entry);
        var retry = await client.PostAsJsonAsync($"/api/food/days/{date}/entries", entry);
        first.EnsureSuccessStatusCode();
        retry.EnsureSuccessStatusCode();
        var firstId = (await first.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("entry").GetProperty("id").GetGuid();
        var retryId = (await retry.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("entry").GetProperty("id").GetGuid();

        (await client.PostAsJsonAsync($"/api/food/days/{date}/entries",
            new { meal = "Dinner", name = "Restaurant", nutrients = new { kcal = 900, proteinG = 40, carbsG = 80, fatG = 40 } })).EnsureSuccessStatusCode();

        var day = await client.GetFromJsonAsync<JsonElement>($"/api/food/days/{date}");
        await client.DeleteAsync($"/api/food/foods/{foodId}");

        Assert.Equal(firstId, retryId);
        Assert.Equal(2, day.GetProperty("entries").GetArrayLength());
        Assert.Equal(1050m, day.GetProperty("totals").GetProperty("kcal").GetDecimal());
        Assert.Equal("Complete", day.GetProperty("status").GetString());
    }

    [SkippableFact]
    public async Task Bad_input_is_a_400_with_a_reason_and_unknown_entries_are_404()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        var badMeal = await client.PostAsJsonAsync("/api/food/days/2026-12-01/entries",
            new { meal = "Brunch", nutrients = new { kcal = 100, proteinG = 0, carbsG = 0, fatG = 0 } });
        var badFood = await client.PostAsJsonAsync("/api/food/foods",
            new { name = "Oil", per100G = new { kcal = 1200, proteinG = 0, carbsG = 0, fatG = 100 } });
        var badTargets = await client.PutAsJsonAsync("/api/food/targets", new { kcal = 100, proteinG = 0, carbsG = 0, fatG = 0 });
        var missing = await client.DeleteAsync($"/api/food/days/2026-12-01/entries/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.BadRequest, badMeal.StatusCode);
        Assert.Contains("Breakfast, Lunch, Dinner or Snacks", await badMeal.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, badFood.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badTargets.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }
}
