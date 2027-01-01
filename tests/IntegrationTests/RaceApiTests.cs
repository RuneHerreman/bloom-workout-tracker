using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Races and the plans built towards them, through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class RaceApiTests(PostgresFixture db)
{
    private static async Task<JsonElement> Race(HttpClient client, Guid id) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/cardio-fuel/")).GetProperty("fuel").GetProperty("races")
            .EnumerateArray().Single(r => r.GetProperty("id").GetGuid() == id);

    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    [SkippableFact]
    public async Task A_triathlon_keeps_its_legs_course_and_result()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);
        var (id, workoutId) = (Guid.NewGuid(), Guid.NewGuid());
        object Body(object? result) => new
        {
            name = "Olympic",
            date = "2027-06-13",
            startTime = "09:00:00",
            sport = "Triathlon",
            minutes = 165,
            swimMinutes = 30,
            transition1Minutes = 3,
            bikeMinutes = 75,
            transition2Minutes = 2,
            swimKm = 1.5,
            bikeKm = 40,
            runKm = 10,
            effort = "Steady",
            course = new { lengthM = 10000, heightsM = new[] { 5, 40, 12 } },
            result,
        };
        (await client.PutAsJsonAsync($"/api/cardio-fuel/races/{id}", Body(null))).EnsureSuccessStatusCode();
        Assert.Equal(JsonValueKind.Null, (await Race(client, id)).GetProperty("result").ValueKind);

        (await client.PutAsJsonAsync($"/api/cardio-fuel/races/{id}", Body(new { seconds = 9600, runSeconds = 3100, feel = 4, workoutId }))).EnsureSuccessStatusCode();
        var race = await Race(client, id);
        Assert.Equal(1.5m, race.GetProperty("swimKm").GetDecimal());
        Assert.Equal(2, race.GetProperty("transition2Minutes").GetInt32());
        Assert.Equal("Steady", race.GetProperty("effort").GetString());
        Assert.Equal([5, 40, 12], race.GetProperty("course").GetProperty("heightsM").EnumerateArray().Select(h => h.GetInt32()));
        Assert.Equal(workoutId, race.GetProperty("result").GetProperty("workoutId").GetGuid());

        // Legs longer than the race.
        Assert.False((await client.PutAsJsonAsync($"/api/cardio-fuel/races/{id}", Body(new { seconds = 3000, runSeconds = 3100 }))).IsSuccessStatusCode);
        Assert.Equal(9600, (await Race(client, id)).GetProperty("result").GetProperty("seconds").GetInt32());
        (await client.DeleteAsync($"/api/cardio-fuel/races/{id}")).EnsureSuccessStatusCode();
    }

    [SkippableFact]
    public async Task A_race_and_a_program_saved_before_the_new_fields_still_open()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);
        var raceId = Guid.NewGuid();
        (await client.PutAsJsonAsync($"/api/cardio-fuel/races/{raceId}",
            new { name = "Half", date = "2027-04-11", startTime = "09:00:00", sport = "Running", distanceKm = 21.1, minutes = 120 })).EnsureSuccessStatusCode();
        var created = await client.PostAsJsonAsync("/api/programs", new
        {
            name = "Half plan",
            days = new[] { new { weekday = "Sunday", templateId = Guid.NewGuid(), lighterLegs = true } },
            weeks = new[] { new { repsDelta = 0, setDelta = 0, deload = false, cardioKm = 30, distances = new[] { new { weekday = "Sunday", km = 12.5 } } } },
        });
        created.EnsureSuccessStatusCode();
        var program = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("program");
        var programId = program.GetProperty("id").GetGuid();
        Assert.True(program.GetProperty("days")[0].GetProperty("lighterLegs").GetBoolean());
        Assert.Equal(12.5m, program.GetProperty("weeks")[0].GetProperty("distances")[0].GetProperty("km").GetDecimal());

        await using (var ctx = db.NewDomainContextOn(BloomApiFactory.Database))
        {
            await ctx.Database.ExecuteSqlRawAsync("""
                UPDATE "CardioFuel" SET "Races" = (SELECT jsonb_agg(r - 'Transition1Minutes' - 'Transition2Minutes' - 'SwimKm' - 'BikeKm' - 'RunKm' - 'Effort' - 'Course' - 'Result')
                    FROM jsonb_array_elements("Races") r) WHERE jsonb_array_length("Races") > 0
                """);
            Assert.Equal(1, await ctx.Database.ExecuteSqlAsync($"""
                UPDATE "TrainingPrograms" SET "Days" = (SELECT jsonb_agg(d - 'LighterLegs') FROM jsonb_array_elements("Days") d),
                    "Weeks" = (SELECT jsonb_agg(w - 'Distances') FROM jsonb_array_elements("Weeks") w) WHERE "Id" = {programId}
                """));
        }

        var race = await Race(client, raceId);
        Assert.Equal("AllOut", race.GetProperty("effort").GetString());
        Assert.Equal(JsonValueKind.Null, race.GetProperty("course").ValueKind);
        var old = (await client.GetFromJsonAsync<JsonElement>("/api/programs")).GetProperty("programs").EnumerateArray().Single(p => p.GetProperty("id").GetGuid() == programId);
        Assert.False(old.GetProperty("days")[0].GetProperty("lighterLegs").GetBoolean());
        Assert.Equal(0, old.GetProperty("weeks")[0].GetProperty("distances").GetArrayLength());
        // And they can be saved again.
        (await client.PutAsJsonAsync($"/api/programs/{programId}/start", new { startDate = "2027-01-04", repeats = false, raceId })).EnsureSuccessStatusCode();

        (await client.DeleteAsync($"/api/programs/{programId}")).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/cardio-fuel/races/{raceId}")).EnsureSuccessStatusCode();
    }
}
