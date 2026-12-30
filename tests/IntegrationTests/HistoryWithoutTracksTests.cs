using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>The GPS files are taken out of the exercises JSON by the database (#229): nothing else may change on the way.</summary>
[Collection(PostgresCollection.Name)]
public sealed class HistoryWithoutTracksTests(PostgresFixture db)
{
    private const string Track = "not-a-real-track-but-stored-as-it-is";

    [SkippableFact]
    public async Task A_list_without_tracks_keeps_everything_else_and_the_file_stays_stored()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        var name = $"Tracks {Guid.NewGuid():N}";
        var response = await client.PostAsJsonAsync("/api/logs", new
        {
            name,
            loggedAt = new DateTime(2025, 3, 4, 9, 0, 0, DateTimeKind.Utc),
            exercises = new object[]
            {
                new
                {
                    exerciseId = Guid.NewGuid(), order = 0, gpxData = Track, gear = new[] { name },
                    sets = new object[] { new { type = "Cardio", order = 0, duration = "00:30:00", distance = 5m, distanceUnit = "Km" } },
                },
                new
                {
                    exerciseId = Guid.NewGuid(), order = 1, note = "second",
                    sets = new object[]
                    {
                        new { type = "Strength", order = 0, reps = 5, weight = 60m, weightUnit = "Kg", marker = "WarmUp" },
                        new { type = "Strength", order = 1, reps = 3, weight = 100.5m, weightUnit = "Kg", rir = 2 },
                    },
                },
            },
        });
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();

        try
        {
            async Task<JsonElement> Listed(string query) =>
                (await client.GetFromJsonAsync<JsonElement>($"/api/logs?name={Uri.EscapeDataString(name)}{query}"))[0];

            var with = await Listed("");
            var without = await Listed("&tracks=false");
            var opened = await client.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");

            Assert.Equal(Track, with.GetProperty("exercises")[0].GetProperty("gpxData").GetString());
            Assert.Equal(Track, opened.GetProperty("exercises")[0].GetProperty("gpxData").GetString());
            Assert.Equal(JsonValueKind.Null, without.GetProperty("exercises")[0].GetProperty("gpxData").ValueKind);
            Assert.True(without.GetProperty("exercises")[0].GetProperty("hasRoute").GetBoolean());
            Assert.False(without.GetProperty("exercises")[1].GetProperty("hasRoute").GetBoolean());

            // Apart from the file itself, both answers are the same to the letter.
            Assert.Equal(
                with.GetRawText().Replace($"\"gpxData\":\"{Track}\"", "\"gpxData\":null"),
                without.GetRawText());

            // Filtering inside the JSON still works on the stripped rows.
            var byGear = await client.GetFromJsonAsync<JsonElement>($"/api/logs?tracks=false&gear={Uri.EscapeDataString(name)}");
            Assert.Equal(id, byGear[0].GetProperty("id").GetGuid());

            // The review history is read once per user: an earlier end is filtered from what is already there.
            var userId = (await client.GetFromJsonAsync<JsonElement>("/api/users/me")).GetProperty("id").GetGuid();
            using var scope = factory.Services.CreateScope();
            var history = scope.ServiceProvider.GetRequiredService<ITrainingHistoryQuery>();
            var all = await history.Fetch(userId, WorkoutKinds.Workout, new DateTime(2025, 4, 1, 0, 0, 0, DateTimeKind.Utc));
            var earlier = await history.Fetch(userId, WorkoutKinds.Workout, new DateTime(2025, 3, 4, 0, 0, 0, DateTimeKind.Utc));
            var read = all.Workouts.Single(w => w.Id == id);
            Assert.True(read.LoggedExercises[0].HasTrack);
            Assert.Null(read.LoggedExercises[0].GpxData);
            Assert.DoesNotContain(earlier.Workouts, w => w.Id == id);
            Assert.Same(all.Exercises, earlier.Exercises);
        }
        finally
        {
            await client.DeleteAsync($"/api/logs/{id}");
        }
    }
}
