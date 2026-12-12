using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Google Health is one more activity source: its connection is an <see cref="ActivitySourceConnection"/> with source "google-health".</summary>
[Collection(PostgresCollection.Name)]
public sealed class GoogleHealthRepositoryTests(PostgresFixture db)
{
    private const string Source = "google-health";

    [SkippableFact]
    public async Task Google_Health_tokens_are_encrypted_at_rest_and_found_by_health_user_id()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var healthUserId = $"hu-{Guid.NewGuid():N}";
        var connection = ActivitySourceConnection.Create(user.Id, Source, healthUserId, "google-access", "google-refresh", DateTime.UtcNow.AddHours(1), "Google Health");
        connection.SetSubscription("bloom-sub");
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var stored = await ctx.Database
            .SqlQuery<string>($"""SELECT "RefreshToken" AS "Value" FROM "ActivitySourceConnections" WHERE "ExternalAccountId" = {healthUserId}""")
            .SingleAsync();
        Assert.DoesNotContain("google-refresh", stored, StringComparison.Ordinal);

        var repo = new ActivitySourceConnectionRepository(ctx);
        var loaded = await repo.ByExternalAccount(Source, healthUserId);
        Assert.True(loaded.HasValue);
        Assert.Equal(("google-access", "google-refresh", "bloom-sub"), (loaded.Value.AccessToken, loaded.Value.RefreshToken, loaded.Value.SubscriptionId));
        Assert.True((await repo.ByUserId(user.Id, Source)).HasValue);
        Assert.Contains(loaded.Value.Id, (await repo.BySource(Source)).Select(c => c.Id));
    }

    [SkippableFact]
    public async Task Tokens_stored_before_google_became_a_source_stay_readable()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var healthUserId = $"hu-{Guid.NewGuid():N}";
        var connection = ActivitySourceConnection.Create(user.Id, Source, healthUserId, "x", "y", DateTime.UtcNow.AddHours(1), "Google Health");
        await TestData.Save(db, ctx => new ActivitySourceConnectionRepository(ctx).Save(connection));

        // What the old GoogleHealthConnections table held: tokens protected under their own purpose.
        var legacy = db.DataProtection.CreateProtector("GoogleHealth.Tokens");
        var access = legacy.Protect("old-access");
        var refresh = legacy.Protect("old-refresh");
        await using (var write = db.NewDomainContext())
            await write.Database.ExecuteSqlAsync($"""UPDATE "ActivitySourceConnections" SET "AccessToken" = {access}, "RefreshToken" = {refresh} WHERE "ExternalAccountId" = {healthUserId}""");

        await using var ctx = db.NewDomainContext();
        var loaded = (await new ActivitySourceConnectionRepository(ctx).ByExternalAccount(Source, healthUserId)).Value;
        Assert.Equal(("old-access", "old-refresh"), (loaded.AccessToken, loaded.RefreshToken));
    }
}
