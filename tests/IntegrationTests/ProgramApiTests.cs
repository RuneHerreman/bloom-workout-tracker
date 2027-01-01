using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Programs (#156) through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class ProgramApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task A_program_is_saved_started_changed_and_read_back()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        var templateId = Guid.NewGuid();
        var created = await client.PostAsJsonAsync("/api/programs", new
        {
            name = $"Block {Guid.NewGuid():N}",
            days = new[] { new { weekday = "Monday", templateId } },
            weeks = new[] { new { rir = 2, repsDelta = -1, setDelta = 0, deload = false } },
        });
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("program").GetProperty("id").GetGuid();

        (await client.PutAsJsonAsync($"/api/programs/{id}/start", new { startDate = "2026-12-07", repeats = true })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync($"/api/programs/{id}/days/2026-12-07", new { to = "2026-12-09" })).EnsureSuccessStatusCode();
        var workoutId = Guid.NewGuid();
        (await client.PutAsJsonAsync($"/api/programs/{id}/days/2026-12-07/workout", new { workoutId })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync($"/api/programs/{id}/days/2026-12-14/workout", new { workoutId = (Guid?)null })).EnsureSuccessStatusCode();

        var program = (await client.GetFromJsonAsync<JsonElement>("/api/programs")).GetProperty("programs")
            .EnumerateArray().Single(p => p.GetProperty("id").GetGuid() == id);
        Assert.Equal("2026-12-07", program.GetProperty("startDate").GetString());
        Assert.Equal(templateId, program.GetProperty("days")[0].GetProperty("templateId").GetGuid());
        Assert.Equal(2, program.GetProperty("weeks")[0].GetProperty("rir").GetInt32());
        Assert.Equal(-1, program.GetProperty("weeks")[0].GetProperty("repsDelta").GetInt32());
        Assert.Equal("2026-12-09", program.GetProperty("changes")[0].GetProperty("to").GetString());

        Assert.Equal(workoutId, program.GetProperty("links")[0].GetProperty("workoutId").GetGuid());
        Assert.Equal(JsonValueKind.Null, program.GetProperty("links")[1].GetProperty("workoutId").ValueKind);

        (await client.DeleteAsync($"/api/programs/{id}")).EnsureSuccessStatusCode();
    }
}
