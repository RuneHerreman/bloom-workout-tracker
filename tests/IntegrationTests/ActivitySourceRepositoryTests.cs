using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for activity-source connections: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class ActivitySourceRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Tokens_are_encrypted_at_rest_and_decrypted_on_load()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var accountId = Random.Shared.NextInt64(1, long.MaxValue).ToString();
        var connection = ActivitySourceConnection.Create(user.Id, "strava", accountId, "access-secret", "refresh-secret",
            DateTime.UtcNow.AddHours(6), "Test Athlete");
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var stored = await ctx.Database
            .SqlQuery<string>($"""SELECT "AccessToken" AS "Value" FROM "ActivitySourceConnections" WHERE "ExternalAccountId" = {accountId}""")
            .SingleAsync();
        Assert.NotEqual("access-secret", stored);

        var loaded = await new ActivitySourceConnectionRepository(ctx).ByExternalAccount("strava", accountId);
        Assert.True(loaded.HasValue);
        Assert.Equal("access-secret", loaded.Value.AccessToken);
        Assert.Equal("refresh-secret", loaded.Value.RefreshToken);
        Assert.Equal(loaded.Value.Id, (await new ActivitySourceConnectionRepository(ctx).ByUserId(user.Id, "strava")).Value.Id);
    }

    [SkippableFact]
    public async Task One_person_can_connect_several_sources_and_the_sync_cursor_round_trips()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var strava = ActivitySourceConnection.Create(user.Id, "strava", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        var garmin = ActivitySourceConnection.Create(user.Id, "garmin", Guid.NewGuid().ToString(), "a", "r", DateTime.UtcNow.AddHours(6), "Athlete");
        var newest = new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc);
        strava.MarkSynced(DateTime.UtcNow, newest);
        await TestData.Save(db, async ctx =>
        {
            await new ActivitySourceConnectionRepository(ctx).Save(strava);
            await new ActivitySourceConnectionRepository(ctx).Save(garmin);
        });

        await using var ctx = db.NewDomainContext();
        var all = await new ActivitySourceConnectionRepository(ctx).All();
        Assert.Contains(all, c => c.Id == garmin.Id);
        Assert.Equal(newest, all.Single(c => c.Id == strava.Id).SyncedThrough);
    }
}
