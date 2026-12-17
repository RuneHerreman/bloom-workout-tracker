using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Recents, copying, saved meals and recipes over HTTP and Postgres (#109).</summary>
[Collection(PostgresCollection.Name)]
public class FasterLoggingApiTests(PostgresFixture db)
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

    private static async Task<Guid> NewFood(HttpClient client, string name, int kcal) =>
        (await Json(await client.PostAsJsonAsync("/api/food/foods", new
        {
            name = $"{name} {Guid.NewGuid():N}",
            per100G = new { kcal, proteinG = 10, carbsG = 10, fatG = 5 },
        }))).GetProperty("id").GetGuid();

    [SkippableFact]
    public async Task A_day_is_copied_saved_and_logged_again_once_per_client_id()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);
        var (from, to, later) = ("2025-03-10", "2025-03-11", "2025-03-12");
        var oats = await NewFood(client, "Oats", 370);
        await Json(await client.PostAsJsonAsync($"/api/food/days/{from}/entries", new { foodId = oats, grams = 200 }));
        await Json(await client.PostAsJsonAsync($"/api/food/days/{from}/entries",
            new { name = "Coffee", nutrients = new { kcal = 5, proteinG = 0, carbsG = 1, fatG = 0 } }));

        var copyId = Guid.NewGuid();
        var copy = new { fromDate = from, clientId = copyId };
        var copied = await Json(await client.PostAsJsonAsync($"/api/food/days/{to}/copy", copy));
        var replayed = await Json(await client.PostAsJsonAsync($"/api/food/days/{to}/copy", copy));

        var saved = await Json(await client.PostAsJsonAsync("/api/food/saved-meals", new { name = "Usual breakfast", date = from }));
        var mealId = saved.GetProperty("id").GetGuid();
        var log = new { savedMealId = mealId, clientId = Guid.NewGuid() };
        await Json(await client.PostAsJsonAsync($"/api/food/days/{later}/saved-meal", log));
        var loggedTwice = await Json(await client.PostAsJsonAsync($"/api/food/days/{later}/saved-meal", log));
        var meals = await client.GetFromJsonAsync<JsonElement>("/api/food/saved-meals");
        var fromDay = await client.GetFromJsonAsync<JsonElement>($"/api/food/days/{from}");
        var recent = await client.GetFromJsonAsync<JsonElement>($"/api/food/recent?today={later}");
        var deleted = await client.DeleteAsync($"/api/food/saved-meals/{mealId}");

        Assert.Equal(2, copied.GetProperty("entries").GetArrayLength());
        Assert.Equal(2, replayed.GetProperty("day").GetProperty("entries").GetArrayLength());
        Assert.Equal(745m, copied.GetProperty("day").GetProperty("totals").GetProperty("kcal").GetDecimal());
        Assert.Equal(2, fromDay.GetProperty("entries").GetArrayLength());
        Assert.Equal(2, loggedTwice.GetProperty("day").GetProperty("entries").GetArrayLength());
        Assert.Contains(meals.GetProperty("meals").EnumerateArray(), m => m.GetProperty("id").GetGuid() == mealId
            && m.GetProperty("items").GetArrayLength() == 2 && m.GetProperty("totals").GetProperty("kcal").GetDecimal() == 745m);
        var oatsRecent = recent.GetProperty("foods").EnumerateArray().Single(f => f.GetProperty("food").GetProperty("id").GetGuid() == oats);
        Assert.Equal(200m, oatsRecent.GetProperty("grams").GetDecimal());
        Assert.Equal(3, oatsRecent.GetProperty("timesLogged").GetInt32()); // logged, copied, from the saved meal
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
    }

    [SkippableFact]
    public async Task A_recipe_is_logged_like_a_food_and_takes_an_ingredients_new_values()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);
        var pasta = await NewFood(client, "Pasta", 350);
        var sauce = await NewFood(client, "Sauce", 100);

        var recipe = await Json(await client.PostAsJsonAsync("/api/food/recipes", new
        {
            name = "Pasta bake",
            ingredients = new[] { new { foodId = pasta, grams = 400 }, new { foodId = sauce, grams = 200 } },
            cookedGrams = 800,
            servings = 4,
        }));
        var recipeId = recipe.GetProperty("id").GetGuid();
        var first = await Json(await client.PostAsJsonAsync("/api/food/days/2025-03-20/entries", new { foodId = recipeId, grams = 200 }));
        (await client.PutAsJsonAsync($"/api/food/foods/{sauce}",
            new { name = "Sauce", per100G = new { kcal = 300, proteinG = 10, carbsG = 10, fatG = 5 } })).EnsureSuccessStatusCode();
        var second = await Json(await client.PostAsJsonAsync("/api/food/days/2025-03-21/entries", new { foodId = recipeId, grams = 200 }));
        var firstAgain = await client.GetFromJsonAsync<JsonElement>("/api/food/days/2025-03-20");
        var nested = await client.PostAsJsonAsync("/api/food/recipes",
            new { name = "Nested", ingredients = new[] { new { foodId = recipeId, grams = 100 } } });
        var asFood = await client.PutAsJsonAsync($"/api/food/foods/{recipeId}",
            new { name = "x", per100G = new { kcal = 1, proteinG = 0, carbsG = 0, fatG = 0 } });

        Assert.Equal("Recipe", recipe.GetProperty("source").GetString());
        Assert.Equal(200m, recipe.GetProperty("servings")[0].GetProperty("grams").GetDecimal());
        Assert.Equal(800m, recipe.GetProperty("recipe").GetProperty("totalGrams").GetDecimal());
        Assert.Equal(400m, first.GetProperty("entry").GetProperty("nutrients").GetProperty("kcal").GetDecimal()); // (1400 + 200) / 4
        Assert.Equal(500m, second.GetProperty("entry").GetProperty("nutrients").GetProperty("kcal").GetDecimal()); // (1400 + 600) / 4
        Assert.Equal(400m, firstAgain.GetProperty("totals").GetProperty("kcal").GetDecimal());
        Assert.Equal(HttpStatusCode.BadRequest, nested.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, asFood.StatusCode);
    }

    [SkippableFact]
    public async Task Recipe_steps_and_an_edited_meal_are_read_back_from_the_database()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await LoggedIn(factory);
        var oats = await NewFood(client, "Oats", 370);
        var milk = await NewFood(client, "Milk", 50);

        var recipe = await Json(await client.PostAsJsonAsync("/api/food/recipes", new
        {
            name = "Porridge",
            description = "Warm",
            steps = new[] { "Boil", "Stir" },
            ingredients = new[] { new { foodId = oats, grams = 80, servingName = "cup", servingCount = 1 } },
        }));
        var recipeId = recipe.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/food/recipes/{recipeId}", new
        {
            name = "Porridge",
            steps = new[] { "Stir", "Boil", "Serve" },
            ingredients = new[] { new { foodId = oats, grams = 100 } },
        })).EnsureSuccessStatusCode();
        var meal = await Json(await client.PostAsJsonAsync("/api/food/saved-meals",
            new { name = "Breakfast", date = "2025-04-01", description = "Weekdays", foods = new[] { new { foodId = oats, grams = 100 } } }));
        var mealId = meal.GetProperty("id").GetGuid();
        await Json(await client.PutAsJsonAsync($"/api/food/saved-meals/{mealId}", new
        {
            name = "Big breakfast",
            items = new object[] { new { foodId = milk, grams = 200 }, new { keep = 0 } },
        }));
        var foods = await client.GetFromJsonAsync<JsonElement>("/api/food/foods");
        var meals = await client.GetFromJsonAsync<JsonElement>("/api/food/saved-meals");

        var stored = foods.EnumerateArray().Single(f => f.GetProperty("id").GetGuid() == recipeId).GetProperty("recipe");
        Assert.Equal(["Stir", "Boil", "Serve"], stored.GetProperty("steps").EnumerateArray().Select(s => s.GetString()));
        var changed = meals.GetProperty("meals").EnumerateArray().Single(m => m.GetProperty("id").GetGuid() == mealId);
        Assert.Equal("Big breakfast", changed.GetProperty("name").GetString());
        Assert.Equal(2, changed.GetProperty("items").GetArrayLength());
        Assert.Equal(470m, changed.GetProperty("totals").GetProperty("kcal").GetDecimal());
    }
}
