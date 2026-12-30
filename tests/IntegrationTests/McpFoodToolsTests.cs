using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The food tools of the MCP epic (#289): describe, copy, complete the plate, close the day, the food database.</summary>
[Collection(PostgresCollection.Name)]
public class McpFoodToolsTests(PostgresFixture db)
{
    private sealed class OneProductDatabase(string barcode) : IFoodDatabase
    {
        public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            Task.FromResult(new FoodSearchResult([]));

        public Task<FoodCandidate?> ByBarcode(string code, CancellationToken ct = default) =>
            Task.FromResult<FoodCandidate?>(code == barcode
                ? new(barcode, "Skyr nature 0%", "Yoplait", new FoodCandidateNutrients(57, 9.5m, 3.6m, 0.5m, 0), 150)
                : null);
    }

    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<Guid> NewFood(HttpClient session, string name, int kcal, int protein)
    {
        var response = await session.PostAsJsonAsync("/api/food/foods", new
        {
            name = $"{name} {Guid.NewGuid():N}",
            per100G = new { kcal, proteinG = protein, carbsG = 10, fatG = 5 },
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task<JsonElement> Day(HttpClient session, string date) =>
        await session.GetFromJsonAsync<JsonElement>($"/api/food/days/{date}");

    [SkippableFact]
    public async Task A_described_meal_comes_back_matched_and_nothing_is_logged()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var word = $"zorbo{Guid.NewGuid():N}"[..12];
        var food = await session.PostAsJsonAsync("/api/food/foods", new { name = word, per100G = new { kcal = 380, proteinG = 13, carbsG = 60, fatG = 7 } });
        food.EnsureSuccessStatusCode();
        const string date = "2020-04-06";
        // Off by default: hidden and refused with the reason, like every switched-off tool.
        var off = await Call(reader, "tools/call", new { name = "describe_meal", arguments = new { text = $"200 g {word}", date } });
        Assert.Contains("Describe a meal is turned off", off.GetProperty("content")[0].GetProperty("text").GetString());
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { loggingAids = new { describeMeal = true } })).EnsureSuccessStatusCode();
        try
        {
            var parsed = await Run(reader, "describe_meal", new { text = $"200 g {word}", date });

            var part = parsed.GetProperty("parts")[0];
            Assert.Equal(word, part.GetProperty("match").GetString());
            Assert.Equal(200, part.GetProperty("items")[0].GetProperty("grams").GetDecimal());
            Assert.Empty((await Day(session, date)).GetProperty("entries").EnumerateArray());
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { loggingAids = new { describeMeal = false } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task One_meal_of_yesterday_is_copied_to_today_with_its_entries()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var oats = await NewFood(session, "Oats", 370, 13);
        var (from, to) = ("2020-05-10", "2020-05-11");
        (await session.PostAsJsonAsync($"/api/food/days/{from}/entries", new { foodId = oats, grams = 80, loggedAt = "2020-05-10T07:30:00Z" })).EnsureSuccessStatusCode();
        (await session.PostAsJsonAsync($"/api/food/days/{from}/entries", new { name = "Pasta", loggedAt = "2020-05-10T19:00:00Z", nutrients = new { kcal = 600, proteinG = 20, carbsG = 100, fatG = 10 } })).EnsureSuccessStatusCode();

        var copied = await Run(writer, "copy_food", new { fromDate = from, toDate = to, from = "2020-05-10T05:00:00+00:00", until = "2020-05-10T11:00:00+00:00" });

        Assert.Single(copied.GetProperty("entries").EnumerateArray());
        var today = (await Day(session, to)).GetProperty("entries").EnumerateArray().ToList();
        Assert.Single(today);
        Assert.Equal(oats, today[0].GetProperty("foodId").GetGuid());
        Assert.Equal(2, (await Day(session, from)).GetProperty("entries").GetArrayLength());

        var whole = await Run(writer, "copy_food", new { fromDate = from, toDate = "2020-05-12" });
        Assert.Equal(2, whole.GetProperty("entries").GetArrayLength());
    }

    [SkippableFact]
    public async Task With_protein_left_the_plate_is_completed_with_foods_of_the_user_and_amounts()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        (await session.PutAsJsonAsync("/api/food/targets", new { kcal = 2000, proteinG = 150, carbsG = 200, fatG = 60, from = "2020-06-01" })).EnsureSuccessStatusCode();
        var rice = await NewFood(session, "Rice", 130, 3);
        var skyr = await NewFood(session, "Skyr", 60, 11);
        foreach (var day in new[] { "2020-06-08", "2020-06-09" })
            foreach (var (food, grams) in new[] { (rice, 150), (skyr, 200) })
                (await session.PostAsJsonAsync($"/api/food/days/{day}/entries", new { foodId = food, grams, loggedAt = $"{day}T12:00:00Z" })).EnsureSuccessStatusCode();

        var offers = await Run(reader, "complete_plate", new { plate = new[] { new { foodId = rice, grams = 150 } }, date = "2020-06-10", at = "2020-06-10T12:00:00+00:00" });

        var first = offers.GetProperty("offers")[0];
        Assert.Equal(skyr, first.GetProperty("food").GetProperty("id").GetGuid());
        Assert.True(first.GetProperty("grams").GetDecimal() > 0);
    }

    [SkippableFact]
    public async Task Closing_the_day_marks_it_complete()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        const string date = "2020-07-13";
        (await session.PostAsJsonAsync($"/api/food/days/{date}/entries", new { name = "Lunch", nutrients = new { kcal = 700, proteinG = 30, carbsG = 80, fatG = 20 } })).EnsureSuccessStatusCode();

        var closed = await Run(writer, "close_food_day", new { date });

        Assert.Equal("Complete", closed.GetProperty("day").GetProperty("status").GetString());
        Assert.Equal("Complete", (await Day(session, date)).GetProperty("status").GetString());
        // Only complete days feed the estimate, and closing marks it stale so the nightly job picks the day up.
        Assert.Equal("Complete", (await Run(writer, "get_food_day", new { date })).GetProperty("day").GetProperty("status").GetString());
    }

    [SkippableFact]
    public async Task A_barcode_finds_the_product_which_is_saved_and_logged()
    {
        db.SkipIfUnavailable();
        var barcode = $"9{Random.Shared.NextInt64(100_000_000_000, 999_999_999_999)}";
        await using var factory = new BloomApiFactory(db, b => b.ConfigureTestServices(s =>
            s.AddScoped<IFoodDatabase>(_ => new OneProductDatabase(barcode))));
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var found = await Run(writer, "search_food_database", new { query = barcode });
        var product = found.GetProperty("products").EnumerateArray().Single();
        Assert.Equal("Skyr nature 0%", product.GetProperty("name").GetString());

        var saved = await Run(writer, "save_database_food", new { query = barcode, externalId = product.GetProperty("externalId").GetString() });
        var foodId = saved.GetProperty("food").GetProperty("id").GetGuid();
        Assert.True(saved.GetProperty("created").GetBoolean());
        var logged = await Run(writer, "log_food", new { items = new[] { new { foodId, grams = 150 } }, date = "2020-08-03" });

        Assert.Single(logged.GetProperty("logged").EnumerateArray());
        Assert.Single((await Day(session, "2020-08-03")).GetProperty("entries").EnumerateArray());
        (await session.DeleteAsync($"/api/food/foods/{foodId}")).EnsureSuccessStatusCode();
    }

    [SkippableTheory]
    [InlineData("copy_food")]
    [InlineData("complete_plate")]
    [InlineData("suggest_meal")]
    [InlineData("close_food_day")]
    [InlineData("get_nutrients")]
    [InlineData("search_food_database")]
    [InlineData("save_database_food")]
    public async Task With_nutrition_off_the_tool_is_not_listed_and_is_refused(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var before = (await Tools(writer)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()).ToList();
        Assert.Contains(tool, before);
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            var names = (await Tools(writer)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()).ToList();
            Assert.DoesNotContain(tool, names);
            var refused = await Call(writer, "tools/call", new { name = tool, arguments = new { } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            Assert.Contains("Nutrition is turned off", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }
}
