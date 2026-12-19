using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#290: building, scaling, swapping and fitting saved meals and recipes by talking, and logging them on chosen days.</summary>
[Collection(PostgresCollection.Name)]
public class McpMealToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<string> NewFood(HttpClient session, string name, decimal kcal, decimal protein, decimal carbs, decimal fat, object[]? servings = null)
    {
        var unique = Tagged(name);
        var response = await session.PostAsJsonAsync("/api/food/foods", new
        {
            name = unique,
            per100G = new { kcal, proteinG = protein, carbsG = carbs, fatG = fat },
            servings = servings ?? [],
        });
        response.EnsureSuccessStatusCode();
        return unique;
    }

    /// <summary>The tests share the seeded user, so every meal and recipe name carries a tag of its own.</summary>
    private static string Tagged(string name) => $"{name} {Guid.NewGuid():N}"[..(name.Length + 9)];

    private static async Task<List<JsonElement>> Recipes(HttpClient session) =>
        [.. (await session.GetFromJsonAsync<JsonElement>("/api/food/foods")).EnumerateArray()
            .Where(f => f.TryGetProperty("recipe", out var r) && r.ValueKind == JsonValueKind.Object)];

    private static async Task<int> SavedMeals(HttpClient session) =>
        (await session.GetFromJsonAsync<JsonElement>("/api/food/saved-meals")).GetProperty("meals").GetArrayLength();

    private static async Task<List<JsonElement>> Entries(HttpClient session, string date, string food) =>
        [.. (await Day(session, date)).GetProperty("entries").EnumerateArray().Where(e => e.GetProperty("name").GetString() == food)];

    private static async Task<JsonElement> Day(HttpClient session, string date) =>
        await session.GetFromJsonAsync<JsonElement>($"/api/food/days/{date}");

    private static async Task<(string Oats, string Milk, string Whey)> OatFoods(HttpClient session) => (
        await NewFood(session, "Oats", 370, 13, 60, 7),
        await NewFood(session, "Milk", 46, 3.4m, 4.8m, 1.5m),
        await NewFood(session, "Whey", 400, 80, 8, 6, [new { name = "scoop", grams = 30 }]));

    private static async Task<JsonElement> SaveOats(HttpClient writer, (string Oats, string Milk, string Whey) foods, string name) =>
        await Run(writer, "save_recipe", new
        {
            name,
            ingredients = new object[]
            {
                new { name = foods.Oats, grams = 80 }, new { name = foods.Milk, grams = 250 }, new { name = foods.Whey, servingName = "scoop" },
            },
            servings = 4,
        });

    [SkippableFact]
    public async Task A_recipe_told_with_its_ingredients_is_saved_with_four_servings_and_values_per_serving()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var name = Tagged("Overnight oats");

        var saved = await SaveOats(writer, await OatFoods(session), name);

        Assert.Empty(saved.GetProperty("unclear").EnumerateArray());
        Assert.Equal(4, saved.GetProperty("recipe").GetProperty("recipe").GetProperty("servings").GetInt32());
        Assert.InRange(saved.GetProperty("perServing").GetProperty("kcal").GetDecimal(), 132, 135);
        var recipe = Assert.Single(await Recipes(session), r => r.GetProperty("name").GetString() == name);
        Assert.Equal(30, recipe.GetProperty("recipe").GetProperty("ingredients")[2].GetProperty("grams").GetDecimal());
    }

    [SkippableFact]
    public async Task An_unclear_ingredient_saves_nothing_and_returns_the_candidates()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var oats = await NewFood(session, "Oats", 370, 13, 60, 7);
        await NewFood(session, "Milk whole", 64, 3.3m, 4.7m, 3.6m);
        await NewFood(session, "Milk skimmed", 35, 3.4m, 5, 0.1m);
        var recipes = (await Recipes(session)).Count;

        var saved = await Run(writer, "save_recipe", new
        {
            name = Tagged("Porridge"),
            ingredients = new object[] { new { name = oats, grams = 80 }, new { name = "Milk", grams = 250 } },
        });

        Assert.Equal(JsonValueKind.Null, saved.GetProperty("recipe").ValueKind);
        Assert.True(Assert.Single(saved.GetProperty("unclear").EnumerateArray()).GetProperty("candidates").GetArrayLength() >= 2);
        Assert.Equal(recipes, (await Recipes(session)).Count);
    }

    [SkippableFact]
    public async Task A_recipe_for_four_scaled_to_two_halves_every_ingredient_and_keeps_the_serving()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var name = Tagged("Overnight oats");
        var saved = await SaveOats(writer, await OatFoods(session), name);
        var id = saved.GetProperty("recipe").GetProperty("id").GetGuid();

        var scaled = await Run(writer, "scale_meal", new { meal = name, servings = 2 });

        var before = saved.GetProperty("recipe").GetProperty("recipe").GetProperty("ingredients").EnumerateArray().Select(i => i.GetProperty("grams").GetDecimal());
        var recipe = (await Recipes(session)).Single(r => r.GetProperty("id").GetGuid() == id).GetProperty("recipe");
        Assert.Equal(before.Select(g => g / 2), recipe.GetProperty("ingredients").EnumerateArray().Select(i => i.GetProperty("grams").GetDecimal()));
        Assert.Equal(2, recipe.GetProperty("servings").GetInt32());
        Assert.Equal(saved.GetProperty("perServing").GetProperty("kcal").GetDouble(), scaled.GetProperty("perServing").GetProperty("kcal").GetDouble(), 0.2);
    }

    [SkippableFact]
    public async Task Swapping_rice_for_potatoes_keeps_the_protein_and_says_what_changed_in_kcal_and_carbs()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var chicken = await NewFood(session, "Chicken", 165, 31, 0, 3.6m);
        var rice = await NewFood(session, "Rice", 130, 2.7m, 28, 0.3m);
        var potatoes = await NewFood(session, "Potatoes", 77, 2, 17, 0.1m);
        var name = Tagged("Chicken and rice");
        await Run(writer, "save_recipe", new
        {
            name,
            ingredients = new object[] { new { name = chicken, grams = 150 }, new { name = rice, grams = 200 } },
            servings = 2,
        });

        var swapped = await Run(writer, "swap_ingredient", new { meal = name, remove = rice, add = new { name = potatoes }, keep = "protein" });

        var protein = (Before: swapped.GetProperty("before").GetProperty("proteinG").GetDecimal(), After: swapped.GetProperty("after").GetProperty("proteinG").GetDecimal());
        Assert.InRange(protein.After, protein.Before * 0.95m, protein.Before * 1.05m);
        Assert.NotEqual(0, swapped.GetProperty("difference").GetProperty("kcal").GetDecimal());
        Assert.NotEqual(0, swapped.GetProperty("difference").GetProperty("carbsG").GetDecimal());
        Assert.Contains(swapped.GetProperty("changes").EnumerateArray(), c => c.GetString()!.StartsWith($"{rice} 200 g → {potatoes}", StringComparison.Ordinal));
        var ingredients = Assert.Single(await Recipes(session), r => r.GetProperty("name").GetString() == name).GetProperty("recipe").GetProperty("ingredients").EnumerateArray().Select(i => i.GetProperty("name").GetString());
        Assert.Equal([chicken, potatoes], ingredients);
    }

    [SkippableFact]
    public async Task Fitting_60g_protein_and_700_kcal_uses_only_my_foods_lands_within_10_percent_and_saves_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var oats = await NewFood(session, "Oats", 370, 13, 60, 7);
        var skyr = await NewFood(session, "Skyr", 60, 11, 4, 0.2m);
        var banana = await NewFood(session, "Banana", 90, 1, 20, 0.3m);
        var (recipes, meals) = ((await Recipes(session)).Count, await SavedMeals(session));

        var fit = await Run(writer, "fit_meal", new { foods = new object[] { new { name = oats }, new { name = skyr }, new { name = banana } }, kcal = 700, proteinG = 60 });

        Assert.All(fit.GetProperty("offPercent").EnumerateObject(), o => Assert.True(o.Value.GetDecimal() <= 10, $"{o.Name} {o.Value}% off"));
        Assert.All(fit.GetProperty("foods").EnumerateArray(), f => Assert.Contains(f.GetProperty("name").GetString(), new[] { oats, skyr, banana }));
        Assert.Equal(recipes, (await Recipes(session)).Count);
        Assert.Equal(meals, await SavedMeals(session));
    }

    [SkippableFact]
    public async Task A_saved_meal_logged_for_monday_and_wednesday_is_on_both_days()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var bread = await NewFood(session, "Bread", 250, 9, 45, 3);
        var toast = Tagged("Toast");
        await Run(writer, "save_meal", new { name = toast, items = new object[] { new { name = bread, grams = 70 } } });

        var logged = await Run(writer, "log_meal", new { meal = toast, dates = new[] { "2021-03-01", "2021-03-03" }, time = "08:00", utcOffset = "+01:00" });

        Assert.Equal(2, logged.GetProperty("dates").GetArrayLength());
        foreach (var date in new[] { "2021-03-01", "2021-03-03" })
        {
            var entry = Assert.Single(await Entries(session, date, bread));
            Assert.Equal(DateTime.Parse($"{date}T07:00:00Z", null, System.Globalization.DateTimeStyles.AdjustToUniversal), entry.GetProperty("loggedAt").GetDateTime().ToUniversalTime());
        }
        Assert.Empty(await Entries(session, "2021-03-02", bread));
    }

    [SkippableFact]
    public async Task Changing_a_saved_meal_or_recipe_leaves_the_entries_already_logged_as_they_were()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var (oats, toast) = (Tagged("Overnight oats"), Tagged("Toast"));
        await SaveOats(writer, await OatFoods(session), oats);
        var bread = await NewFood(session, "Bread", 250, 9, 45, 3);
        await Run(writer, "save_meal", new { name = toast, items = new object[] { new { name = bread, grams = 70 } } });
        const string date = "2021-04-05";
        await Run(writer, "log_meal", new { meal = oats, dates = new[] { date } });
        await Run(writer, "log_meal", new { meal = toast, dates = new[] { date } });
        var before = (await Day(session, date)).GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("nutrients").GetProperty("kcal").GetDecimal()).ToList();
        Assert.Equal(2, (await Entries(session, date, oats)).Count + (await Entries(session, date, bread)).Count);

        Assert.NotEqual(JsonValueKind.Null, (await Run(writer, "scale_meal", new { meal = oats, factor = 2 })).GetProperty("recipe").ValueKind);
        Assert.NotEqual(JsonValueKind.Null, (await Run(writer, "scale_meal", new { meal = toast, factor = 0.5 })).GetProperty("meal").ValueKind);

        Assert.Equal(before, (await Day(session, date)).GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("nutrients").GetProperty("kcal").GetDecimal()));
    }
}
