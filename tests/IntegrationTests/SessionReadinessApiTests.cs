using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Health;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>The readiness check-in (#89): over HTTP, and as a dated series another feature can read.</summary>
[Collection(PostgresCollection.Name)]
public class SessionReadinessApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task A_check_in_is_stored_once_per_day_and_refused_when_switched_off()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        object Answers(int mood) => new { date = "2026-12-01", fatigue = 2, sleepQuality = 4, soreness = 3, stress = 2, mood };
        async Task<bool> CheckedIn() => (await client.GetFromJsonAsync<JsonElement>("/api/health/session-readiness?date=2026-12-01")).GetProperty("checkedIn").GetBoolean();

        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync("/api/health/check-in", Answers(4))).StatusCode);
        await Prompt("Always");
        Assert.False(await CheckedIn());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/health/check-in", Answers(6))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync("/api/health/check-in", Answers(4))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync("/api/health/check-in", Answers(5))).StatusCode);
        Assert.True(await CheckedIn());
        await Prompt("Never");

        async Task Prompt(string value) =>
            (await client.PatchAsJsonAsync("/api/users/me/preferences", new { prompts = new { readinessCheckIn = value } })).EnsureSuccessStatusCode();
    }

    [SkippableFact]
    public async Task Check_ins_read_back_as_a_dated_series_of_one_user()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 12, 1);
        await TestData.Save(db, async ctx =>
        {
            var repo = new WellnessCheckInRepository(ctx);
            await repo.Save(WellnessCheckIn.Create(user.Id, day.AddDays(1), 1, 2, 3, 4, 5));
            await repo.Save(WellnessCheckIn.Create(user.Id, day, 2, 4, 3, 2, 4));
            await repo.Save(WellnessCheckIn.Create(user.Id, day.AddDays(2), 3, 3, 3, 3, 3));
            await repo.Save(WellnessCheckIn.Create(other.Id, day, 5, 5, 5, 5, 5));
        });

        await using var ctx = db.NewDomainContext();
        var series = await new WellnessCheckInRepository(ctx).ForUser(user.Id, day, day.AddDays(1));

        Assert.Equal([day, day.AddDays(1)], series.Select(c => c.Date));
        Assert.Equal([19, 17], series.Select(c => c.Score));
        Assert.Equal((1, 2, 3, 4, 5), (series[1].Fatigue, series[1].SleepQuality, series[1].Soreness, series[1].Stress, series[1].Mood));
        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, c =>
            new WellnessCheckInRepository(c).Save(WellnessCheckIn.Create(user.Id, day, 1, 1, 1, 1, 1))));
    }
}
