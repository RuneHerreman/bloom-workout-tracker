using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Routes;
using TestFixtures;

namespace IntegrationTests;

/// <summary>A FIT file through the real pipeline and Postgres (#398): read, put on a log, and read again.</summary>
[Collection(PostgresCollection.Name)]
public sealed class TrackFileApiTests(PostgresFixture db)
{
    private static Task<HttpResponseMessage> Upload(HttpClient client, byte[] file) => client.PostAsync("/api/routes/files", new ByteArrayContent(file));

    [SkippableFact]
    public async Task A_file_is_read_put_on_the_log_that_is_there_and_recognised_the_second_time()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login", new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        var at = new DateTime(2024, 3, 9, 7, 30, 0, DateTimeKind.Utc);
        // Indoors: no positions anywhere on its way through the database.
        var fit = new FitFile().FileId().Session(2);
        var shift = (int)(at - FitFile.Start).TotalSeconds;
        for (var i = 0; i <= 600; i++) fit.Record(shift + i, distanceM: i * 8, hr: 140 + i % 7, watts: 180);

        var created = await client.PostAsJsonAsync("/api/logs", new
        {
            name = "Trainer",
            loggedAt = at.AddMinutes(20),
            exercises = new[] { new { exerciseId = Guid.NewGuid(), order = 0, sets = new[] { new { type = "Cardio", order = 0 } } } },
        });
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
        try
        {
            var read = await (await Upload(client, fit.Build())).EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(4800, read.GetProperty("distanceM").GetDouble());
            Assert.Equal(JsonValueKind.Null, read.GetProperty("polyline").ValueKind);
            var offer = read.GetProperty("loggedAs").EnumerateArray().Single(l => l.GetProperty("workoutId").GetGuid() == id);
            Assert.True(offer.GetProperty("canAdd").GetBoolean());

            var file = read.GetProperty("file").GetString();
            var added = await (await client.PutAsJsonAsync($"/api/routes/{id}/file", new { file })).EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(added.GetProperty("added").GetBoolean());

            var streams = await client.GetFromJsonAsync<JsonElement>($"/api/routes/{id}/streams");
            Assert.Equal(0, streams.GetProperty("lat").GetArrayLength());
            Assert.Equal(JsonValueKind.Null, streams.GetProperty("polyline").ValueKind);
            Assert.Equal(streams.GetProperty("count").GetInt32(), streams.GetProperty("powerW").GetArrayLength());
            Assert.Equal(0, (await client.GetFromJsonAsync<JsonElement>("/api/routes/polylines?from=2024-03-09&to=2024-03-09")).GetProperty("routes").GetArrayLength());
            var set = (await client.GetFromJsonAsync<JsonElement>($"/api/logs/{id}")).GetProperty("exercises")[0].GetProperty("sets")[0];
            Assert.Equal((4.8m, "00:10:00"), (set.GetProperty("distance").GetDecimal(), set.GetProperty("duration").GetString()));

            var again = await (await Upload(client, fit.Build())).Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(again.GetProperty("loggedAs")[0].GetProperty("sameFile").GetBoolean());
            Assert.False((await (await client.PutAsJsonAsync($"/api/routes/{id}/file", new { file })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("added").GetBoolean());

            var other = new FitFile().FileId().Session(2).Record(shift, distanceM: 0).Record(shift + 60, distanceM: 300).Build();
            Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/routes/{id}/file", new { file = TrackPayload.Store(other) })).StatusCode);

            var damaged = await Upload(client, fit.Build()[..^40]);
            Assert.Equal(HttpStatusCode.UnprocessableEntity, damaged.StatusCode);
            Assert.Contains("The file is damaged.", await damaged.Content.ReadAsStringAsync());
            using var anonymous = factory.NewClient();
            Assert.Equal(HttpStatusCode.Unauthorized, (await Upload(anonymous, fit.Build())).StatusCode);
        }
        finally { await client.DeleteAsync($"/api/logs/{id}"); }
    }
}
