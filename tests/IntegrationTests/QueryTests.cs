using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared.ValueObjects;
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
        var rows = await new FindLoggedWorkoutsQuery(qctx).Fetch(WorkoutKinds.Workout, w => w.UserId == userId);

        var trained = await new TrainingDaysQuery(qctx).Fetch(userId, WorkoutKinds.Workout, new DateOnly(2026, 10, 2), new DateOnly(2026, 11, 1), TimeZoneInfo.Utc);
        Assert.Equal([new DateOnly(2026, 11, 1)], trained);

        // 00:00 UTC is 01:00 in Brussels: the same day; the older workout stays out of the window either way.
        var brussels = TimeZoneInfo.FindSystemTimeZoneById("Europe/Brussels");
        Assert.Equal([new DateOnly(2026, 11, 1)], await new TrainingDaysQuery(qctx).Fetch(userId, WorkoutKinds.Workout, new DateOnly(2026, 10, 2), new DateOnly(2026, 11, 1), brussels));
        Assert.Equal(["Newer", "Older"], rows.Select(r => r.Name));
        Assert.Equal(exercise.Id.Value, Assert.Single(rows[0].LoggedExercises).ExerciseId);
    }

    [SkippableFact]
    public async Task Superset_grouping_written_by_the_domain_is_read_by_the_query_side()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        LoggedSet[] Sets() => [LoggedSet.CreateStrength(0, 10, 20m, WeightUnit.Kg, null)];
        var workout = LoggedWorkout.Create(user.Id, "Arms",
        [
            LoggedExercise.Create(exercise.Id, 0, [.. Sets()], group: ExerciseGroup.Create("B", 1)),
            LoggedExercise.Create(exercise.Id, 1, [.. Sets()], group: ExerciseGroup.Create("B", 2)),
            LoggedExercise.Create(exercise.Id, 2, [.. Sets()]),
        ]);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var qctx = db.NewQueryContext();
        var userId = user.Id.Value;
        var row = Assert.Single(await new FindLoggedWorkoutsQuery(qctx).Fetch(WorkoutKinds.Workout, w => w.UserId == userId));

        Assert.Equal(["B1", "B2", null], row.LoggedExercises.OrderBy(e => e.Order).Select(e => e.Group is null ? null : $"{e.Group.Letter}{e.Group.Position}"));
    }

    [SkippableFact]
    public async Task Training_history_holds_the_users_workouts_before_the_cutoff_with_their_exercises_and_goal()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var (other, otherExercise) = await TestData.SeedUserWithExercise(db);
        LoggedWorkout Log(Bloom.Domain.Users.UserId owner, Bloom.Domain.Exercises.Exercise e, string name, DateTime at) =>
            LoggedWorkout.Create(owner, name, [LoggedExercise.Create(e.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1)])], loggedAt: at);
        await TestData.Save(db, async ctx =>
        {
            var repo = new LoggedWorkoutRepository(ctx);
            await repo.Save(Log(user.Id, exercise, "Before", new DateTime(2026, 3, 8, 12, 0, 0, DateTimeKind.Utc)));
            await repo.Save(Log(user.Id, exercise, "After", new DateTime(2026, 3, 9, 0, 0, 0, DateTimeKind.Utc)));
            await repo.Save(Log(other.Id, otherExercise, "Someone else", new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc)));
        });

        await using var qctx = db.NewQueryContext();
        var history = await new TrainingHistoryQuery(qctx).Fetch(user.Id.Value, WorkoutKinds.Workout, new DateTime(2026, 3, 9, 0, 0, 0, DateTimeKind.Utc));

        Assert.Equal("Before", Assert.Single(history.Workouts).Name);
        var mapped = Assert.Single(history.Exercises);
        Assert.Equal((exercise.Id.Value, "Strength"), (mapped.Id, mapped.Type));
        Assert.Contains(mapped.TargetMuscles, m => m.Value == "Chest");
        Assert.Equal(4, history.WeeklyActiveDaysGoal);
    }

    [SkippableFact]
    public async Task Training_sets_are_flattened_out_of_the_workout_json()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Mixed",
        [
            LoggedExercise.Create(exercise.Id, 0,
            [
                LoggedSet.CreateStrength(0, 10, 60m, WeightUnit.Kg, null, SetMarker.WarmUp),
                LoggedSet.CreateStrength(1, 5, 225m, WeightUnit.Lbs, 2),
            ]),
            LoggedExercise.Create(exercise.Id, 1, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(95), 3.1m, DistanceUnit.Miles)]),
        ], loggedAt: new DateTime(2026, 11, 3, 7, 30, 0, DateTimeKind.Utc));
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var qctx = db.NewQueryContext();
        var sets = await new TrainingSetsQuery(qctx).Fetch(user.Id.Value, WorkoutKinds.Workout, null);

        Assert.Equal(3, sets.Count);
        Assert.All(sets, s => Assert.Equal(new DateTime(2026, 11, 3, 7, 30, 0, DateTimeKind.Utc), s.LoggedAt));
        Assert.Equal(SetMarker.WarmUp, sets[0].Marker);
        Assert.Equal((5, 225m, WeightUnit.Lbs, 2), (sets[1].Reps!.Value, sets[1].Weight!.Value, sets[1].Weight!.Unit, sets[1].Rir!.Value));
        Assert.Equal(ExerciseType.Cardio, sets[2].Type);
        Assert.Equal((3.1m, DistanceUnit.Miles, TimeSpan.FromMinutes(95)), (sets[2].Distance!.Value, sets[2].Distance!.Unit, sets[2].Duration!.Value));
    }
}
