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

/// <summary>Driven-adapter contract for the WorkoutTemplate repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class WorkoutTemplateRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Workout_template_round_trips()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var template = WorkoutTemplate.Create(user.Id, "Upper A",
        [
            TemplateExercise.Create(exercise.Id, 0,
            [
                PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10),
                PlannedSet.CreateStrengthLike(ExerciseType.Strength, 1, 8, rir: 2),
            ]),
        ]);
        await TestData.Save(db, ctx => new WorkoutTemplateRepository(ctx).Save(template));

        await using var ctx = db.NewDomainContext();
        var loaded = await new WorkoutTemplateRepository(ctx).ById(template.Id);

        Assert.True(loaded.HasValue);
        Assert.Equal(template.Name, loaded.Value.Name);
        Assert.Equal([null, 2], Assert.Single(loaded.Value.TemplateExercises).Sets.OrderBy(x => x.Order).Select(x => x.Rir));

        await using var query = db.NewQueryContext();
        var data = await query.WorkoutTemplates.SingleAsync(t => t.Id == template.Id.Value);
        Assert.Equal([null, 2], Assert.Single(data.TemplateExercises).Sets.OrderBy(x => x.Order).Select(x => x.Rir));
    }

    [SkippableFact]
    public async Task Superset_grouping_round_trips_on_templates_and_logged_workouts()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        ExerciseGroup G(int position) => ExerciseGroup.Create("A", position);
        var template = WorkoutTemplate.Create(user.Id, "Arms",
        [
            TemplateExercise.Create(exercise.Id, 0, [PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10)], group: G(1)),
            TemplateExercise.Create(exercise.Id, 1, [PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10)], group: G(2)),
            TemplateExercise.Create(exercise.Id, 2, [PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10)]),
        ]);
        LoggedSet[] Sets() => [LoggedSet.CreateStrength(0, 10, 20m, WeightUnit.Kg, null)];
        var workout = LoggedWorkout.Create(user.Id, "Arms",
        [
            LoggedExercise.Create(exercise.Id, 0, [.. Sets()], group: G(1)),
            LoggedExercise.Create(exercise.Id, 1, [.. Sets()], group: G(2)),
            LoggedExercise.Create(exercise.Id, 2, [.. Sets()]),
        ]);
        await TestData.Save(db, async ctx =>
        {
            await new WorkoutTemplateRepository(ctx).Save(template);
            await new LoggedWorkoutRepository(ctx).Save(workout);
        });

        await using var ctx = db.NewDomainContext();
        var loadedTemplate = await new WorkoutTemplateRepository(ctx).ById(template.Id);
        var loadedWorkout = await new LoggedWorkoutRepository(ctx).ById(workout.Id);

        Assert.Equal(["A1", "A2", null], loadedTemplate.Value.TemplateExercises.OrderBy(e => e.Order).Select(e => e.Group?.Label));
        Assert.Equal(["A1", "A2", null], loadedWorkout.Value.LoggedExercises.OrderBy(e => e.Order).Select(e => e.Group?.Label));

        // Unlink and save again: back to normal exercises.
        await TestData.Save(db, async c =>
        {
            var repo = new LoggedWorkoutRepository(c);
            var existing = (await repo.ById(workout.Id)).Value;
            existing.Update("Arms", null, existing.LoggedAt,
                [.. existing.LoggedExercises.Select(e => LoggedExercise.Create(e.ExerciseId, e.Order, [.. Sets()]))]);
            await repo.Save(existing);
        });
        await using var after = db.NewDomainContext();
        Assert.All((await new LoggedWorkoutRepository(after).ById(workout.Id)).Value.LoggedExercises, e => Assert.Null(e.Group));
    }
}
