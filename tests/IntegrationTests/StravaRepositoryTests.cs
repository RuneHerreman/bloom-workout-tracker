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

/// <summary>Driven-adapter contract for the Strava repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class StravaRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Strava_tokens_are_encrypted_at_rest_and_decrypted_on_load()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var athleteId = Random.Shared.NextInt64(1, long.MaxValue);
        var connection = StravaConnection.Create(user.Id, athleteId, "access-secret", "refresh-secret",
            DateTime.UtcNow.AddHours(6), "Test Athlete");
        await TestData.Save(db, ctx => new StravaConnectionRepository(ctx).Save(connection));

        await using var ctx = db.NewDomainContext();
        var stored = await ctx.Database
            .SqlQuery<string>($"""SELECT "AccessToken" AS "Value" FROM "StravaConnections" WHERE "StravaAthleteId" = {athleteId}""")
            .SingleAsync();
        Assert.NotEqual("access-secret", stored);

        var loaded = await new StravaConnectionRepository(ctx).ByStravaAthleteId(athleteId);
        Assert.True(loaded.HasValue);
        Assert.Equal("access-secret", loaded.Value.AccessToken);
        Assert.Equal("refresh-secret", loaded.Value.RefreshToken);
    }
}
