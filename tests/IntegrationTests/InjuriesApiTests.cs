using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Injuries (#396) through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class InjuriesApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Mark_change_end_and_delete()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        async Task<List<JsonElement>> All() => [.. (await client.GetFromJsonAsync<JsonElement>("/api/injuries")).GetProperty("injuries").EnumerateArray()];

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var (avoid, fine) = (Guid.NewGuid(), Guid.NewGuid());
        object Body(DateOnly? end = null, string area = "Shoulder", string? side = "Left") => new { area, side, start = today.AddDays(-2), end, avoid = new[] { avoid }, fine = new[] { fine } };

        var added = await client.PostAsJsonAsync("/api/injuries", Body());
        added.EnsureSuccessStatusCode();
        var id = (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("injury").GetProperty("id").GetGuid();
        (await client.PostAsJsonAsync("/api/injuries", Body(area: "Knee", side: null))).EnsureSuccessStatusCode();

        var stored = (await All()).Single(i => i.GetProperty("id").GetGuid() == id);
        Assert.Equal(("Shoulder", "Left"), (stored.GetProperty("area").GetString(), stored.GetProperty("side").GetString()));
        Assert.Equal(avoid, stored.GetProperty("avoid")[0].GetGuid());
        Assert.Equal(fine, stored.GetProperty("fine")[0].GetGuid());

        (await client.PutAsJsonAsync($"/api/injuries/{id}", Body(today))).EnsureSuccessStatusCode();
        Assert.Equal(today.ToString("yyyy-MM-dd"), (await All()).Single(i => i.GetProperty("id").GetGuid() == id).GetProperty("end").GetString());

        (await client.GetAsync("/api/injuries/suggestions?area=Knee")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/injuries/suggestions?area=Soul")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/injuries", Body(area: "Neck"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync($"/api/injuries/{Guid.NewGuid()}", Body())).StatusCode);

        foreach (var injury in await All())
            Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/injuries/{injury.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Empty(await All());
    }
}
