using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#296: finding a workout from a description and comparing two workouts or two periods. Each test logs into its own random year (1980-1999): the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpFindCompareToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<Guid> ExerciseId(HttpClient client, string name) =>
        (await Run(client, "search_exercises", new { q = name })).GetProperty("exercises")[0].GetProperty("id").GetGuid();

    private sealed record Lift(Guid Exercise, params (int Reps, decimal Kg)[] Sets);

    private static async Task<string> Log(HttpClient session, string name, string date, params Lift[] lifts)
    {
        var response = await session.PostAsJsonAsync("/api/logs/import", new
        {
            fileName = $"find-{Guid.NewGuid():N}.json",
            workouts = new[]
            {
                new
                {
                    name,
                    loggedAt = $"{date}T10:00:00Z",
                    exercises = lifts.Select((l, i) => new
                    {
                        exerciseId = l.Exercise, order = i, gear = Array.Empty<string>(),
                        sets = l.Sets.Select((s, n) => new { type = "Strength", order = n, reps = s.Reps, weight = s.Kg, weightUnit = "Kg" }).ToArray(),
                    }).ToArray(),
                },
            },
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("importedIds")[0].GetString()!;
    }

    [SkippableFact]
    public async Task The_leg_day_with_the_first_140_squat_comes_back_first()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var year = Random.Shared.Next(1980, 2000);
        var tag = Guid.NewGuid().ToString("N")[..8];
        var squat = await ExerciseId(reader, "Squat");
        await Log(session, $"Leg day {tag}", $"{year}-03-01", new Lift(squat, (5, 130)));
        var first = await Log(session, $"Leg day {tag}", $"{year}-03-10", new Lift(squat, (3, 140)));
        var later = await Log(session, $"Leg day {tag}", $"{year}-03-20", new Lift(squat, (1, 150)));

        var found = await Run(reader, "find_workout", new { text = $"leg day {tag}", exercise = "squat", weightKg = 140, from = $"{year}-01-01", to = $"{year}-12-31" });

        Assert.Equal([first, later], found.GetProperty("matches").EnumerateArray().Select(m => m.GetProperty("id").GetString()));
    }

    [SkippableFact]
    public async Task Nothing_matching_says_so_and_lists_the_nearest()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var year = Random.Shared.Next(1980, 2000);
        var tag = Guid.NewGuid().ToString("N")[..8];
        var squat = await ExerciseId(reader, "Squat");
        var close = await Log(session, $"Legs {tag}", $"{year}-05-01", new Lift(squat, (3, 130)));

        var found = await Run(reader, "find_workout", new { text = $"legs {tag}", exercise = "squat", weightKg = 200, from = $"{year}-01-01", to = $"{year}-12-31" });

        Assert.Equal(0, found.GetProperty("matches").GetArrayLength());
        Assert.StartsWith("Nothing matches", found.GetProperty("message").GetString());
        Assert.Equal(close, found.GetProperty("nearest")[0].GetProperty("id").GetString());
    }

    [SkippableFact]
    public async Task Two_workouts_compare_per_exercise_side_by_side()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var year = Random.Shared.Next(1980, 2000);
        var squat = await ExerciseId(reader, "Squat");
        var bench = await ExerciseId(reader, "Bench Press");
        var one = await Log(session, "Block A", $"{year}-02-01", new Lift(squat, (5, 100), (5, 100)), new Lift(bench, (5, 60)));
        var two = await Log(session, "Block B", $"{year}-02-08", new Lift(squat, (5, 110), (5, 110), (5, 110)));

        var compared = (await Run(reader, "compare", new { firstWorkoutId = one, secondWorkoutId = two })).GetProperty("workouts");

        var exercises = compared.GetProperty("exercises").EnumerateArray().ToList();
        var squats = exercises.Single(e => e.GetProperty("name").GetString() == "Squat");
        Assert.Equal(2, squats.GetProperty("first").GetProperty("sets").GetInt32());
        Assert.Equal(3, squats.GetProperty("second").GetProperty("sets").GetInt32());
        Assert.Equal(110, squats.GetProperty("second").GetProperty("topSet").GetProperty("weightKg").GetDecimal());
        Assert.True(squats.GetProperty("e1rmChangeKg").GetDecimal() > 0);
        Assert.Equal(1000, squats.GetProperty("first").GetProperty("volumeKg").GetDecimal());
        Assert.Equal(1650, squats.GetProperty("second").GetProperty("volumeKg").GetDecimal());
        Assert.Equal(JsonValueKind.Null, exercises.Single(e => e.GetProperty("name").GetString() == "Bench Press").GetProperty("second").ValueKind);
    }

    [SkippableFact]
    public async Task Two_periods_compare_side_by_side_with_the_change()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        var year = Random.Shared.Next(1980, 2000);
        var squat = await ExerciseId(reader, "Squat");
        await Log(session, "Week one", $"{year}-04-02", new Lift(squat, (10, 100)));
        await Log(session, "Week two", $"{year}-04-09", new Lift(squat, (10, 100)), new Lift(squat, (10, 50)));

        var periods = (await Run(reader, "compare", new
        {
            firstFrom = $"{year}-04-01",
            firstTo = $"{year}-04-07",
            secondFrom = $"{year}-04-08",
            secondTo = $"{year}-04-14",
        })).GetProperty("periods");

        Assert.Equal(1000, periods.GetProperty("first").GetProperty("volumeKg").GetDecimal());
        Assert.Equal(1500, periods.GetProperty("second").GetProperty("volumeKg").GetDecimal());
        var volume = periods.GetProperty("changes").EnumerateArray().Single(c => c.GetProperty("name").GetString() == "volumeKg");
        Assert.Equal(500, volume.GetProperty("change").GetDecimal());
        Assert.Equal(50, volume.GetProperty("changePct").GetDecimal());
    }

    [SkippableFact]
    public async Task Compare_needs_two_workouts_or_two_periods()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var result = await Call(reader, "tools/call", new { name = "compare", arguments = new { } });

        Assert.True(result.GetProperty("isError").GetBoolean());
    }
}
