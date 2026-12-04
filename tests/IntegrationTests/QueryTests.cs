using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Queries;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

namespace IntegrationTests;

/// <summary>
/// The read side (QueryDbContext + *Data records) maps the same tables as the write side.
/// Writing through a repository and reading through a query object proves both mappings agree.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class QueryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Logged_workouts_written_by_the_domain_are_read_by_the_query_side()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var older = LoggedWorkout.Create(user.Id, "Older", [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1)])],
            loggedAt: new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc));
        var newer = LoggedWorkout.Create(user.Id, "Newer", [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 105m, WeightUnit.Kg, 1)])],
            loggedAt: new DateTime(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc));
        await TestData.Save(db, async ctx =>
        {
            var repo = new LoggedWorkoutRepository(ctx);
            await repo.Save(older);
            await repo.Save(newer);
        });

        await using var qctx = db.NewQueryContext();
        var userId = user.Id.Value;
        var rows = await new FindLoggedWorkoutsQuery(qctx).Fetch(w => w.UserId == userId);

        Assert.Equal(["Newer", "Older"], rows.Select(r => r.Name));
        Assert.Equal(exercise.Id.Value, Assert.Single(rows[0].LoggedExercises).ExerciseId);
    }
}
