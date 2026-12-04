using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>
/// Driven-adapter contract: what an aggregate looks like after a save + reload through a *new* context
/// must equal what was saved. Catches mapping mistakes (owned types, converters, value objects) that the
/// in-memory test doubles in UnitTests cannot.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class RepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task User_round_trips_and_is_found_by_email()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using var ctx = db.NewDomainContext();
        var loaded = await new UserRepository(ctx).ByEmail(Email.Create(user.Email.Value));

        Assert.True(loaded.HasValue);
        Assert.Equal(user.Id, loaded.Value.Id);
        Assert.Equal(user.Username, loaded.Value.Username);
        Assert.Equal(user.BirthDate, loaded.Value.BirthDate);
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
    public async Task Workout_template_round_trips()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var template = WorkoutTemplate.Create(user.Id, "Upper A",
        [
            TemplateExercise.Create(exercise.Id, 0,
            [
                PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10),
                PlannedSet.CreateStrengthLike(ExerciseType.Strength, 1, 8),
            ]),
        ]);
        await TestData.Save(db, ctx => new WorkoutTemplateRepository(ctx).Save(template));

        await using var ctx = db.NewDomainContext();
        var loaded = await new WorkoutTemplateRepository(ctx).ById(template.Id);

        Assert.True(loaded.HasValue);
        Assert.Equal(template.Name, loaded.Value.Name);
        Assert.Equal(2, Assert.Single(loaded.Value.TemplateExercises).Sets.Count);
    }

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

    [SkippableFact]
    public async Task User_preferences_round_trip_and_missing_settings_read_as_defaults()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        user.UpdatePreferences(new PreferenceChanges
        {
            NutritionModule = false,
            WeeklyRecapEmail = true,
            SessionRpePrompt = PromptFrequency.TemplateSessionsOnly,
            MutedInsightTopics = [InsightTopic.Weather],
        });
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using (var ctx = db.NewDomainContext())
        {
            var loaded = await new UserRepository(ctx).ById(user.Id);
            Assert.Equal(PreferencesJsonSnapshot(user.Preferences), PreferencesJsonSnapshot(loaded.Value.Preferences));
        }

        // A row written before a setting existed: the missing setting gets its default.
        await using (var ctx = db.NewDomainContext())
        {
            const string oldRow = """{"NutritionModule":false}""";
            await ctx.Database.ExecuteSqlAsync($"""UPDATE "Users" SET "Preferences" = {oldRow}::jsonb WHERE "Id" = {user.Id.Value}""");
            var loaded = await new UserRepository(ctx).ById(user.Id);
            Assert.False(loaded.Value.Preferences.NutritionModule);
            Assert.True(loaded.Value.Preferences.CardioModule);
            Assert.Equal(PromptFrequency.Always, loaded.Value.Preferences.SessionRpePrompt);
        }
    }

    private static string PreferencesJsonSnapshot(UserPreferences p) =>
        System.Text.Json.JsonSerializer.Serialize(p with { MutedInsightTopics = p.MutedInsightTopics.Order().ToHashSet() });
}
