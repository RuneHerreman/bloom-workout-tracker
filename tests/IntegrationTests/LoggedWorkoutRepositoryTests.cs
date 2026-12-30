using Bloom.Application.Contracts;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Reviews;
using Bloom.Domain.Shared.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for the LoggedWorkout repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class LoggedWorkoutRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Logged_workout_client_id_is_unique_per_user_and_found_again()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var clientId = Guid.NewGuid();
        LoggedWorkout New(Guid? id) => LoggedWorkout.Create(user.Id, "Offline session",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 8, 80m, WeightUnit.Kg, 2)])], clientId: id);
        var first = New(clientId);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(first));

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new LoggedWorkoutRepository(ctx);
            Assert.Equal(first.Id, (await repo.ByClientId(user.Id, clientId)).Value.Id);
            Assert.False((await repo.ByClientId(TestData.NewUser().Id, clientId)).HasValue);
        }

        // The database itself refuses a second workout for the same client id (a retried sync that raced the first)...
        await Assert.ThrowsAnyAsync<DbUpdateException>(() => TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(New(clientId))));
        // ...while workouts without one (logged online, imported) are unrestricted.
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(New(null)));
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(New(null)));
    }

    [SkippableFact]
    public async Task A_recording_round_trips_without_peaks_and_with_confirmed_ones()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Merged session",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 8, 80m, WeightUnit.Kg, 2), LoggedSet.CreateStrength(1, 8, 80m, WeightUnit.Kg, 2)])]);
        var start = new DateTime(2026, 12, 10, 10, 0, 0, DateTimeKind.Utc);
        workout.AttachActivity(WorkoutActivity.Create("google-health", "a1", start, 2700, 118, 120));
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout)); // no peaks yet: an inbox accept or merge

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new LoggedWorkoutRepository(ctx);
            var loaded = (await repo.ById(workout.Id)).Value;
            Assert.Empty(loaded.Activity!.Peaks);
            loaded.ConfirmSetPeaks([new SetHeartRatePeak(0, 0, 250), new SetHeartRatePeak(0, 1, 730)]);
            await repo.Save(loaded);
            await ctx.SaveChangesAsync();
        }

        await using var verify = db.NewDomainContext();
        var again = (await new LoggedWorkoutRepository(verify).ById(workout.Id)).Value;
        Assert.Equal([250, 730], again.Activity!.Peaks.Select(p => p.Second));
        Assert.Equal(118, again.Activity.AvgHeartRate);
    }

    [SkippableFact]
    public async Task Workouts_from_a_source_without_a_track_are_the_ones_not_yet_checked()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var start = new DateTime(2026, 12, 10, 10, 0, 0, DateTimeKind.Utc);
        LoggedWorkout New(string name, string? externalId, string? gpx = null, WorkoutActivity? recording = null)
        {
            var workout = LoggedWorkout.Create(user.Id, name,
                [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 8, 80m, WeightUnit.Kg, 2)], gpx)],
                externalId: externalId, loggedAt: start);
            if (recording is not null) workout.AttachActivity(recording);
            return workout;
        }
        WorkoutActivity Recording(string source) => WorkoutActivity.Create(source, Guid.NewGuid().ToString(), start, 600, null, null);

        LoggedWorkout[] workouts =
        [
            New("imported", "strava:1"),
            New("merged", null, recording: Recording("strava")),
            New("has a file", "strava:2", gpx: "file"),
            New("checked", "strava:3", recording: Recording("strava").WithTrackChecked()),
            New("watch", "google-health:4", recording: Recording("google-health")),
            New("by hand", null),
        ];
        foreach (var workout in workouts)
            await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var ctx = db.NewDomainContext();
        var found = await new LoggedWorkoutRepository(ctx).WithoutTrack(user.Id, "strava", 10);

        Assert.Equal(["imported", "merged"], found.Select(w => w.Name).Order());
    }

    [SkippableFact]
    public async Task Logged_workout_is_found_by_its_external_id_per_user()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var externalId = $"strava:{Guid.NewGuid()}";
        var workout = LoggedWorkout.Create(user.Id, "Imported run",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 8, 80m, WeightUnit.Kg, 2)])],
            externalId: externalId);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var ctx = db.NewDomainContext();
        var repo = new LoggedWorkoutRepository(ctx);
        var found = await repo.ByExternalId(user.Id, externalId);
        var otherUser = await repo.ByExternalId(TestData.NewUser().Id, externalId);

        Assert.True(found.HasValue);
        Assert.Equal(workout.Id, found.Value.Id);
        Assert.False(otherUser.HasValue);
        Assert.False((await repo.ByExternalId(user.Id, "strava:none")).HasValue);
    }

    [SkippableFact]
    public async Task Logged_workout_round_trips_with_exercises_and_sets()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Push day",
        [
            LoggedExercise.Create(exercise.Id, 0,
            [
                LoggedSet.CreateStrength(0, 8, 80m, WeightUnit.Kg, 2),
                LoggedSet.CreateStrength(1, 6, 85.5m, WeightUnit.Kg, 1),
            ], note: "felt strong", gear: ["belt"]),
        ], note: "PR attempt", loggedAt: new DateTime(2026, 11, 30, 18, 0, 0, DateTimeKind.Utc));
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(workout));

        await using var ctx = db.NewDomainContext();
        var loaded = await new LoggedWorkoutRepository(ctx).ById(workout.Id);

        Assert.True(loaded.HasValue);
        var w = loaded.Value;
        Assert.Equal("Push day", w.Name);
        Assert.Equal("PR attempt", w.Note);
        Assert.Equal(workout.LoggedAt, w.LoggedAt);
        var ex = Assert.Single(w.LoggedExercises);
        Assert.Equal(exercise.Id, ex.ExerciseId);
        Assert.Equal(["belt"], ex.Gear);
        Assert.Equal([80m, 85.5m], ex.Sets.OrderBy(s => s.Order).Select(s => s.Weight!.Value));
        Assert.Equal([8, 6], ex.Sets.OrderBy(s => s.Order).Select(s => s.Reps!.Value));
    }

    [SkippableFact]
    public async Task Logged_workout_session_rpe_round_trips_and_a_missing_one_stays_null()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        LoggedExercise[] OneExercise() => [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, null)])];
        var rated = LoggedWorkout.Create(user.Id, "Rated", [.. OneExercise()], sessionRpe: SessionRpe.Create(10));
        var unrated = LoggedWorkout.Create(user.Id, "Old workout", [.. OneExercise()]);
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(rated));
        await TestData.Save(db, ctx => new LoggedWorkoutRepository(ctx).Save(unrated));

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new LoggedWorkoutRepository(ctx);
            Assert.Equal(10, (await repo.ById(rated.Id)).Value.SessionRpe!.Value);
            Assert.Null((await repo.ById(unrated.Id)).Value.SessionRpe);
        }

        await using (var ctx = db.NewQueryContext())
        {
            var rows = await ctx.Set<LoggedWorkoutData>().Where(l => l.UserId == user.Id.Value).ToListAsync();
            Assert.Equal(10, rows.Single(r => r.Id == rated.Id.Value).SessionRpe);
            Assert.Null(rows.Single(r => r.Id == unrated.Id.Value).SessionRpe);
        }

        await TestData.Save(db, async ctx =>
        {
            var repo = new LoggedWorkoutRepository(ctx);
            var loaded = (await repo.ById(rated.Id)).Value;
            loaded.RateSession(null);
            await repo.Save(loaded);
        });
        await using var after = db.NewDomainContext();
        Assert.Null((await new LoggedWorkoutRepository(after).ById(rated.Id)).Value.SessionRpe);
    }
}
