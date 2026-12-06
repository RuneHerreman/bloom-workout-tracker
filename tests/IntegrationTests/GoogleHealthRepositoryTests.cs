using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Reviews;
using Bloom.Domain.Shared.ValueObjects;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for the GoogleHealth repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class GoogleHealthRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Google_Health_tokens_are_encrypted_at_rest_and_found_by_health_user_id()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var healthUserId = $"hu-{Guid.NewGuid():N}";
        var connection = GoogleHealthConnection.Create(user.Id, healthUserId, "google-access", "google-refresh", DateTime.UtcNow.AddHours(1));
        connection.SetSubscription("bloom-sub");
        await TestData.Save(db, ctx => new GoogleHealthConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var stored = await ctx.Database
            .SqlQuery<string>($"""SELECT "RefreshToken" AS "Value" FROM "GoogleHealthConnections" WHERE "HealthUserId" = {healthUserId}""")
            .SingleAsync();
        Assert.NotEqual("google-refresh", stored);
        Assert.DoesNotContain("google-refresh", stored, StringComparison.Ordinal);

        var loaded = await new GoogleHealthConnectionRepository(ctx).ByHealthUserId(healthUserId);
        Assert.True(loaded.HasValue);
        Assert.Equal(("google-access", "google-refresh", "bloom-sub"), (loaded.Value.AccessToken, loaded.Value.RefreshToken, loaded.Value.SubscriptionId));
        Assert.True((await new GoogleHealthConnectionRepository(ctx).ByUserId(user.Id)).HasValue);
    }
}
