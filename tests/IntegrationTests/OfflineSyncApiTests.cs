using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Offline logging (#74): the outbox replays creates, so the same client id must never log a session twice.</summary>
[Collection(PostgresCollection.Name)]
public class OfflineSyncApiTests(PostgresFixture db)
{
    private static object Body(string name, Guid? clientId) => new
    {
        name,
        clientId,
        exercises = new[]
        {
            new
            {
                exerciseId = Guid.NewGuid(),
                order = 0,
                sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 50m, weightUnit = "Kg" } },
            },
        },
    };

    private static async Task<Guid> Created(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
    }

    [SkippableFact]
    public async Task A_create_retried_with_the_same_client_id_returns_the_same_workout_and_stores_it_once()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        var clientId = Guid.NewGuid();
        var name = $"Offline {clientId:N}";

        var first = await Created(await client.PostAsJsonAsync("/api/logs", Body(name, clientId)));
        // The retry may even carry an edited name: the server already has this session, so it is not changed or duplicated.
        var retry = await Created(await client.PostAsJsonAsync("/api/logs", Body(name + " (retry)", clientId)));
        var other = await Created(await client.PostAsJsonAsync("/api/logs", Body(name + " (other)", Guid.NewGuid())));

        var logs = await client.GetFromJsonAsync<JsonElement>("/api/logs");
        var names = logs.EnumerateArray().Select(l => l.GetProperty("name").GetString()).ToList();
        await client.DeleteAsync($"/api/logs/{first}");
        await client.DeleteAsync($"/api/logs/{other}");

        Assert.Equal(first, retry);
        Assert.NotEqual(first, other);
        Assert.Single(names, n => n == name);
        Assert.DoesNotContain(name + " (retry)", names);
    }
}
