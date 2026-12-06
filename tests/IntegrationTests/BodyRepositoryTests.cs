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

/// <summary>Driven-adapter contract for the Body repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class BodyRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Body_measurements_are_queried_per_user_by_date()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var d1 = new DateOnly(2026, 11, 1);
        var d2 = new DateOnly(2026, 11, 8);
        await TestData.Save(db, async ctx =>
        {
            var repo = new BodyMeasurementRepository(ctx);
            await repo.Save(BodyMeasurement.Create(user.Id, d1, 81m, 15m, BodyMeasurementSource.Manual));
            await repo.Save(BodyMeasurement.Create(user.Id, d2, 80.2m, null, BodyMeasurementSource.Manual));
            await repo.Save(BodyMeasurement.Create(other.Id, d2, 99m, null, BodyMeasurementSource.Manual));
        });

        await using var ctx = db.NewDomainContext();
        var repo = new BodyMeasurementRepository(ctx);

        Assert.Equal([d1, d2], (await repo.ForUser(user.Id)).Select(m => m.Date));
        Assert.Equal([d2], (await repo.ForUser(user.Id, from: d2)).Select(m => m.Date));
        Assert.Equal(80.2m, (await repo.Latest(user.Id))!.WeightKg);
        Assert.Equal(15m, (await repo.OnDate(user.Id, d1))!.BodyFatPct);
        Assert.Null(await repo.OnDate(user.Id, new DateOnly(2026, 11, 2)));
    }
}
