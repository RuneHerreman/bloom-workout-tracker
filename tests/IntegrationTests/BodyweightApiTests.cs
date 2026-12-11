using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Bodyweight exercises (#157): what's logged stays, the total load comes back with it.</summary>
[Collection(PostgresCollection.Name)]
public class BodyweightApiTests(PostgresFixture db)
{
    private static readonly Guid PullUp = Guid.Parse("019d059e-d220-71db-8a1a-ec7569490046");
    private static readonly Guid Bench = Guid.Parse("019d059e-d220-71db-8a1a-ec7569490001");

    private static object Body(Guid exerciseId, decimal weight, DateTime at) => new
    {
        name = $"Bodyweight {Guid.NewGuid():N}",
        loggedAt = at,
        exercises = new[] { new { exerciseId, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5, weight, weightUnit = "Kg" } } } },
    };

    private static async Task<JsonElement> FirstSet(HttpClient client, string id) =>
        (await client.GetFromJsonAsync<JsonElement>($"/api/logs/{id}")).GetProperty("exercises")[0].GetProperty("sets")[0];

    [SkippableFact]
    public async Task Total_load_uses_the_body_weight_of_that_time_and_bad_weights_are_refused()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        // Long ago, so the weigh-ins are the only ones around.
        (await client.PutAsJsonAsync("/api/body/2012-01-01", new { weightKg = 80m })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync("/api/body/2012-06-01", new { weightKg = 90m })).EnsureSuccessStatusCode();
        var ids = new List<string>();

        async Task<JsonElement> Log(Guid exercise, decimal weight, int month)
        {
            var response = await client.PostAsJsonAsync("/api/logs", Body(exercise, weight, new DateTime(2012, month, 15, 12, 0, 0, DateTimeKind.Utc)));
            response.EnsureSuccessStatusCode();
            var id = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetString()!;
            ids.Add(id);
            return await FirstSet(client, id);
        }

        var added = await Log(PullUp, 10, 1);
        var assisted = await Log(PullUp, -20, 1);
        var plain = await Log(PullUp, 0, 7);
        var bench = await Log(Bench, 60, 1);
        var at = new DateTime(2012, 1, 15, 12, 0, 0, DateTimeKind.Utc);
        var tooMuch = await client.PostAsJsonAsync("/api/logs", Body(PullUp, -80, at));
        var negative = await client.PostAsJsonAsync("/api/logs", Body(Bench, -5, at));

        foreach (var id in ids) await client.DeleteAsync($"/api/logs/{id}");
        await client.DeleteAsync("/api/body/2012-01-01");
        await client.DeleteAsync("/api/body/2012-06-01");

        Assert.Equal((10m, 90m), (added.GetProperty("weight").GetDecimal(), added.GetProperty("loadKg").GetDecimal()));
        Assert.Equal((-20m, 60m), (assisted.GetProperty("weight").GetDecimal(), assisted.GetProperty("loadKg").GetDecimal()));
        Assert.Equal(90m, plain.GetProperty("loadKg").GetDecimal());
        Assert.Equal(JsonValueKind.Null, bench.GetProperty("loadKg").ValueKind);
        Assert.Equal(HttpStatusCode.BadRequest, tooMuch.StatusCode);
        Assert.Contains("nothing to lift", await tooMuch.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, negative.StatusCode);
    }
}
