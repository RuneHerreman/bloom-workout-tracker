using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Main and helper muscles in the exercise catalog (#298).</summary>
[Collection(PostgresCollection.Name)]
public class MainMusclesApiTests(PostgresFixture db)
{
    private static List<string> Strings(JsonElement e, string property) =>
        e.GetProperty(property).EnumerateArray().Select(m => m.GetString()!).ToList();

    private async Task<(BloomApiFactory, HttpClient)> SignIn()
    {
        var factory = new BloomApiFactory(db);
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return (factory, client);
    }

    [SkippableFact]
    public async Task Every_seeded_exercise_has_one_or_two_main_muscles_listed_first()
    {
        db.SkipIfUnavailable();
        var (factory, client) = await SignIn();
        await using var _ = factory;
        using var __ = client;

        var catalog = (await client.GetFromJsonAsync<JsonElement>("/api/exercises")).EnumerateArray()
            .Where(e => !e.GetProperty("isCustom").GetBoolean()).ToList();

        Assert.True(catalog.Count > 300);
        Assert.All(catalog, e =>
        {
            var main = Strings(e, "mainMuscles");
            Assert.InRange(main.Count, 1, 2);
            Assert.Equal(main, Strings(e, "targetMuscles").Take(main.Count));
        });
        var row = catalog.Single(e => e.GetProperty("name").GetString() == "Barbell Row");
        Assert.Equal(["Mid back", "Lats"], Strings(row, "mainMuscles"));
        var bench = catalog.Single(e => e.GetProperty("name").GetString() == "Bench Press");
        Assert.Equal(["Chest"], Strings(bench, "mainMuscles"));
    }

    [SkippableFact]
    public async Task Main_muscles_are_saved_and_one_that_isnt_listed_is_refused()
    {
        db.SkipIfUnavailable();
        var (factory, client) = await SignIn();
        await using var _ = factory;
        using var __ = client;
        var name = $"Main {Guid.NewGuid():N}";

        var refused = await client.PostAsJsonAsync("/api/exercises", new
        {
            name,
            description = "Pull.",
            type = "Strength",
            targetMuscles = new[] { "Biceps", "Lats" },
            mainMuscles = new[] { "Quads" },
        });
        var created = await client.PostAsJsonAsync("/api/exercises", new
        {
            name,
            description = "Pull.",
            type = "Strength",
            targetMuscles = new[] { "Biceps", "Mid back", "Lats" },
            mainMuscles = new[] { "Lats", "Mid back" },
        });
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("exerciseId").GetString();
        var saved = (await client.GetFromJsonAsync<JsonElement>("/api/exercises")).EnumerateArray().Single(e => e.GetProperty("id").GetString() == id);
        await client.DeleteAsync($"/api/exercises/{id}");

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal(["Mid back", "Lats", "Biceps"], Strings(saved, "targetMuscles"));
        Assert.Equal(["Mid back", "Lats"], Strings(saved, "mainMuscles"));
    }
}
