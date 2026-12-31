using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>Writes at the same moment to one row (#364): a food day, a workout and the settings are each saved whole, so none may undo another.</summary>
[Collection(PostgresCollection.Name)]
public class ConcurrentWritesApiTests(PostgresFixture db)
{
    private const int AtOnce = 8;

    private static async Task<HttpClient> SignUp(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/register", new { email = $"same-time-{Guid.NewGuid():N}@example.com", password = "long-enough" })).EnsureSuccessStatusCode();
        return client;
    }

    private static async Task AllSucceed(IEnumerable<Task<HttpResponseMessage>> requests)
    {
        foreach (var response in await Task.WhenAll(requests))
            Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}");
    }

    private static async Task<JsonElement> Get(HttpClient client, string path) => await client.GetFromJsonAsync<JsonElement>($"/api/{path}");

    [SkippableFact]
    public async Task Foods_logged_and_removed_at_once_all_count()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignUp(factory);
        var date = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        async Task<List<string>> Entries() =>
            [.. (await Get(client, $"food/days/{date}")).GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("id").GetString()!)];

        // The first of the day too: they all make the day.
        await AllSucceed(Enumerable.Range(1, AtOnce).Select(i => client.PostAsJsonAsync($"/api/food/days/{date}/entries", new
        {
            clientId = Guid.NewGuid(),
            name = $"Snack {i}",
            nutrients = new { kcal = 100, proteinG = 5, carbsG = 10, fatG = 3 },
        })));
        var entries = await Entries();
        Assert.Equal(AtOnce, entries.Count);

        await AllSucceed(entries.Take(AtOnce - 1).Select(id => client.DeleteAsync($"/api/food/days/{date}/entries/{id}")));
        Assert.Equal(entries[^1], Assert.Single(await Entries()));
    }

    [SkippableFact]
    public async Task Settings_changed_at_once_are_all_kept()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignUp(factory);
        object[] changes =
        [
            new { modules = new { cardio = false } }, new { modules = new { goals = false } }, new { modules = new { nutrition = false } },
            new { modules = new { leaderboard = false } }, new { modules = new { programs = false } },
        ];

        await AllSucceed(changes.Select(c => client.PatchAsJsonAsync("/api/users/me/preferences", c)));

        var modules = (await Get(client, "users/me/preferences")).GetProperty("modules");
        foreach (var module in new[] { "cardio", "goals", "nutrition", "leaderboard", "programs" })
            Assert.False(modules.GetProperty(module).GetBoolean(), $"{module} was undone");
    }

    [SkippableFact]
    public async Task Sets_and_notes_added_to_one_workout_at_once_are_all_kept()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await McpTestClient.SignedUpFresh(factory);
        var id = await LogWorkout(factory, session);
        // An assistant that sends its calls in parallel; each with a session of its own, as the test client numbers every call the same.
        var assistants = new List<HttpClient>();
        for (var i = 0; i < AtOnce; i++) assistants.Add(await McpTestClient.WithToken(factory, session, "read", "write"));

        var answers = await Task.WhenAll(assistants.Select((a, i) => i % 2 == 0
            ? McpTestClient.Call(a, "tools/call", new { name = "add_workout_note", arguments = new { workoutId = id, note = $"note {i}" } })
            : McpTestClient.Call(a, "tools/call", new { name = "log_sets", arguments = new { workoutId = id, exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 10 + i, weight = 60 } } } } } })));

        Assert.All(answers, a => Assert.False(a.TryGetProperty("isError", out var error) && error.GetBoolean(), a.ToString()));
        var stored = await Get(session, $"logs/{id}");
        var note = stored.GetProperty("note").GetString()!;
        Assert.All(Enumerable.Range(0, AtOnce).Where(i => i % 2 == 0), i => Assert.Contains($"note {i}", note));
        var sets = stored.GetProperty("exercises").EnumerateArray().Sum(e => e.GetProperty("sets").GetArrayLength());
        Assert.Equal(2 + AtOnce / 2, sets);
    }

    [SkippableFact]
    public async Task A_change_based_on_an_older_workout_is_refused_and_can_be_tried_again()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await McpTestClient.SignedUpFresh(factory);
        var id = EntityId.New<LoggedWorkoutId>(await LogWorkout(factory, session));

        await using var first = factory.Services.CreateAsyncScope();
        await using var second = factory.Services.CreateAsyncScope();
        var (one, two) = (first.ServiceProvider.GetRequiredService<IUnitOfWork>(), second.ServiceProvider.GetRequiredService<IUnitOfWork>());
        var mine = (await one.Repo<ILoggedWorkoutRepository>().ById(id)).Value;
        var theirs = (await two.Repo<ILoggedWorkoutRepository>().ById(id)).Value;

        // Only the exercises change, one JSON column: that has to count as a change of the workout.
        mine.RemoveLastSet();
        await one.Do();
        theirs.RemoveLastSet();
        var refused = await Assert.ThrowsAsync<ConcurrentChangeException>(() => two.Do());

        // Not a 4xx: the offline outbox would take that as refused for good.
        Assert.Equal(503, Bloom.Infrastructure.ExceptionHandlers.BloomExceptionHandler.Classify(refused).Status);
    }

    private static async Task<Guid> LogWorkout(BloomApiFactory factory, HttpClient session)
    {
        using var writer = await McpTestClient.WithToken(factory, session, "read", "write");
        var made = await McpTestClient.Call(writer, "tools/call", new
        {
            name = "log_workout",
            arguments = new { name = "Push day", exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 5, weight = 100 }, new { reps = 5, weight = 100 } } } } },
        });
        return JsonElement.Parse(made.GetProperty("content")[0].GetProperty("text").GetString()!).GetProperty("workoutId").GetGuid();
    }
}
