using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>Food search and saving products over HTTP (#108), with a stand-in food database.</summary>
[Collection(PostgresCollection.Name)]
public class FoodSearchApiTests(PostgresFixture db)
{
    private sealed class OneProductDatabase(string barcode) : IFoodDatabase
    {
        public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            Task.FromResult(new FoodSearchResult([Product]));

        public Task<FoodCandidate?> ByBarcode(string code, CancellationToken ct = default) =>
            Task.FromResult(code == barcode ? Product : null);

        private FoodCandidate Product => new(barcode, "Skyr nature 0%", "Yoplait", new FoodCandidateNutrients(57, 9.5m, 3.6m, 0.5m, 0), 150);
    }

    private static async Task<HttpClient> LoggedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    [SkippableFact]
    public async Task A_scanned_product_is_saved_once_and_found_as_your_food_afterwards()
    {
        db.SkipIfUnavailable();
        var barcode = $"9{Random.Shared.NextInt64(100_000_000_000, 999_999_999_999)}";
        await using var factory = new BloomApiFactory(db, b => b.ConfigureTestServices(s =>
            s.AddScoped<IFoodDatabase>(_ => new OneProductDatabase(barcode))));
        using var client = await LoggedIn(factory);

        var found = await client.GetFromJsonAsync<JsonElement>($"/api/food/search?q={barcode}");
        var product = found.GetProperty("products").EnumerateArray().Single();
        Assert.Equal(57m, product.GetProperty("per100G").GetProperty("kcal").GetDecimal());
        Assert.Equal(150m, product.GetProperty("servings")[0].GetProperty("grams").GetDecimal());
        Assert.True(product.GetProperty("complete").GetBoolean());

        var body = new
        {
            externalId = barcode,
            name = "Skyr nature 0%",
            brand = "Yoplait",
            per100G = new { kcal = 57, proteinG = 9.5, carbsG = 3.6, fatG = 0.5, fibreG = 0 },
            servings = new[] { new { name = "serving", grams = 150 } },
        };
        var first = await (await client.PostAsJsonAsync("/api/food/foods/from-database", body)).Content.ReadFromJsonAsync<JsonElement>();
        var second = await (await client.PostAsJsonAsync("/api/food/foods/from-database", body)).Content.ReadFromJsonAsync<JsonElement>();
        var again = await client.GetFromJsonAsync<JsonElement>($"/api/food/search?q={barcode}");
        var foodId = first.GetProperty("food").GetProperty("id").GetGuid();
        var copies = (await client.GetFromJsonAsync<JsonElement>("/api/food/foods")).EnumerateArray()
            .Count(f => f.GetProperty("externalId").GetString() == barcode);
        await client.DeleteAsync($"/api/food/foods/{foodId}");

        Assert.True(first.GetProperty("created").GetBoolean());
        Assert.False(second.GetProperty("created").GetBoolean());
        Assert.Equal(foodId, second.GetProperty("food").GetProperty("id").GetGuid());
        Assert.Equal(1, copies);
        Assert.Equal(foodId, again.GetProperty("foods").EnumerateArray().Single().GetProperty("id").GetGuid());
        Assert.Empty(again.GetProperty("products").EnumerateArray());
    }

    [SkippableFact]
    public async Task Water_found_by_search_can_be_saved_logged_and_counts_toward_the_days_water()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, b => b.ConfigureTestServices(s =>
            s.AddScoped<IFoodDatabase>(_ => new OneProductDatabase("9111111111111"))));
        using var client = await LoggedIn(factory);
        const string date = "2020-03-03";
        // Other tests may have made this user's copy of Water already; start without it so search offers the candidate.
        foreach (var f in (await client.GetFromJsonAsync<JsonElement>("/api/food/foods")).EnumerateArray()
                     .Where(f => f.GetProperty("externalId").GetString() == "bloom:1").ToList())
            await client.DeleteAsync($"/api/food/foods/{f.GetProperty("id").GetGuid()}");

        var found = await client.GetFromJsonAsync<JsonElement>("/api/food/search?q=water");
        var water = found.GetProperty("products")[0];
        Assert.Equal("Water", water.GetProperty("name").GetString());
        // Saved exactly as the app sends it: the id the search gave, through the endpoint's own validation.
        var save = await client.PostAsJsonAsync("/api/food/foods/from-database", new
        {
            externalId = water.GetProperty("externalId").GetString(),
            source = water.GetProperty("source").GetString(),
            name = water.GetProperty("name").GetString(),
            per100G = water.GetProperty("per100G"),
            servings = water.GetProperty("servings"),
        });
        save.EnsureSuccessStatusCode();
        var food = (await save.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("food").GetProperty("id").GetGuid();
        var entry = await (await client.PostAsJsonAsync($"/api/food/days/{date}/entries", new { foodId = food, grams = 250 })).Content.ReadFromJsonAsync<JsonElement>();
        var logged = await client.PostAsJsonAsync($"/api/food/days/{date}/water", new { ml = 500 });
        var total = (await client.GetFromJsonAsync<JsonElement>($"/api/food/days/{date}/water")).GetProperty("water").GetProperty("ml").GetInt32();
        var again = await client.GetFromJsonAsync<JsonElement>("/api/food/search?q=water");
        foreach (var e in (await client.GetFromJsonAsync<JsonElement>($"/api/food/days/{date}")).GetProperty("entries").EnumerateArray())
            await client.DeleteAsync($"/api/food/days/{date}/entries/{e.GetProperty("id").GetGuid()}");
        await client.DeleteAsync($"/api/food/foods/{food}");

        logged.EnsureSuccessStatusCode();
        Assert.Equal(750, total);
        Assert.Equal(0, entry.GetProperty("entry").GetProperty("nutrients").GetProperty("kcal").GetDecimal());
        Assert.Equal("Water", again.GetProperty("foods").EnumerateArray().Single(f => f.GetProperty("externalId").GetString() == "bloom:1").GetProperty("name").GetString());
    }

    [SkippableFact]
    public async Task With_the_food_database_off_own_foods_still_come_back_with_a_note()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);   // OpenFoodFacts:Enabled = false
        using var client = await LoggedIn(factory);
        var name = $"Overnight oats {Guid.NewGuid():N}";
        var created = await (await client.PostAsJsonAsync("/api/food/foods",
            new { name, per100G = new { kcal = 150, proteinG = 6, carbsG = 22, fatG = 4 } })).Content.ReadFromJsonAsync<JsonElement>();

        var result = await client.GetFromJsonAsync<JsonElement>($"/api/food/search?q={Uri.EscapeDataString(name)}");
        await client.DeleteAsync($"/api/food/foods/{created.GetProperty("id").GetGuid()}");

        Assert.True(result.GetProperty("onlineUnavailable").GetBoolean());
        Assert.Equal(name, result.GetProperty("foods").EnumerateArray().Single().GetProperty("name").GetString());
        Assert.Empty(result.GetProperty("products").EnumerateArray());
    }

    [SkippableFact]
    public async Task A_bad_barcode_or_a_missing_value_is_a_400()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);

        var badCode = await client.PostAsJsonAsync("/api/food/foods/from-database",
            new { externalId = "12ab", name = "Thing", per100G = new { kcal = 100, proteinG = 1, carbsG = 1, fatG = 1 } });
        var noValues = await client.PostAsJsonAsync("/api/food/foods/from-database", new { externalId = "12345678", name = "Thing" });
        var tooShort = await client.GetAsync("/api/food/search?q=a");

        Assert.Equal(HttpStatusCode.BadRequest, badCode.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, noValues.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, tooShort.StatusCode);
    }
}
