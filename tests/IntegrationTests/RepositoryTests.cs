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
            var rows = await ctx.LoggedWorkouts.Where(l => l.UserId == user.Id.Value).ToListAsync();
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
    public async Task Food_round_trips_with_servings_and_is_searched_per_user_by_name_or_brand()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var bread = Food.Create(user.Id, "Wholegrain bread", "Bakery 50%", Nutrients.Create(250, 10, 40, 4, 7),
            [ServingSize.Create("slice", 30), ServingSize.Create("loaf", 800)]);
        var skyr = Food.Create(user.Id, "Skyr", null, Nutrients.Create(63, 11, 4, 0.2m), source: FoodSource.OpenFoodFacts, externalId: "5701234567890");
        await TestData.Save(db, async ctx =>
        {
            var repo = new FoodRepository(ctx);
            await repo.Save(bread);
            await repo.Save(skyr);
            await repo.Save(Food.Create(other.Id, "Bread", null, Nutrients.Create(250, 10, 40, 4)));
        });

        await using var ctx = db.NewDomainContext();
        var repo = new FoodRepository(ctx);
        var loaded = (await repo.ById(bread.Id)).Value;

        Assert.Equal(bread.Per100G, loaded.Per100G);
        Assert.Equal(bread.Servings, loaded.Servings);
        Assert.Equal(["Skyr", "Wholegrain bread"], (await repo.ForUser(user.Id)).Select(f => f.Name));
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "BREAD")).Select(f => f.Name));
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "50%")).Select(f => f.Name));
        Assert.Equal(skyr.Id, (await repo.ByExternalId(user.Id, FoodSource.OpenFoodFacts, "5701234567890"))!.Id);
        Assert.Null(await repo.ByExternalId(other.Id, FoodSource.OpenFoodFacts, "5701234567890"));
    }

    [SkippableFact]
    public async Task Food_day_round_trips_its_entries_and_status()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var date = new DateOnly(2026, 12, 5);
        var bread = Food.Create(user.Id, "Bread", null, Nutrients.Create(250, 10, 40, 4, 7), [ServingSize.Create("slice", 30)]);
        var day = FoodDay.Create(user.Id, date);
        var clientId = Guid.NewGuid();
        var fromFood = day.LogFood(clientId, bread, 60, "slice", 2);
        var quick = day.QuickAdd(null, "Restaurant", Nutrients.Create(900, 40, 80, 40));
        day.SetStatus(FoodDayStatus.Incomplete);
        await TestData.Save(db, ctx => new FoodDayRepository(ctx).Save(day));

        await using (var ctx = db.NewDomainContext())
        {
            var loaded = await new FoodDayRepository(ctx).OnDate(user.Id, date);
            Assert.NotNull(loaded);
            Assert.Equal(FoodDayStatus.Incomplete, loaded.Status);
            var e1 = loaded.Entries.Single(e => e.Id == fromFood.Id);
            Assert.Equal(clientId, e1.ClientId);
            Assert.Equal(bread.Id, e1.FoodId);
            Assert.Equal(bread.Per100G, e1.Per100G);
            Assert.Equal(fromFood.Nutrients, e1.Nutrients);
            Assert.Equal(("slice", 2m, 60m), (e1.ServingName, e1.ServingCount!.Value, e1.Grams!.Value));
            var e2 = loaded.Entries.Single(e => e.Id == quick.Id);
            Assert.True(e2.IsQuickAdd);
            Assert.Null(e2.Per100G);
            Assert.Equal(day.Totals, loaded.Totals);

            // A change to the entries is saved too (the JSON column is tracked).
            loaded.Remove(quick.Id);
            await new FoodDayRepository(ctx).Save(loaded);
            await ctx.SaveChangesAsync();
        }

        await using var after = db.NewDomainContext();
        var reloaded = await new FoodDayRepository(after).OnDate(user.Id, date);
        Assert.Single(reloaded!.Entries);
        Assert.Single(await new FoodDayRepository(after).ForUser(user.Id, date, date));
    }

    [SkippableFact]
    public async Task Recipe_round_trips_its_ingredients_and_foods_are_found_by_id_per_user()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var pasta = Food.Create(user.Id, "Pasta", null, Nutrients.Create(350, 12, 70, 2));
        var mince = Food.Create(user.Id, "Mince", null, Nutrients.Create(250, 20, 0, 18, 1));
        var recipe = Food.CreateRecipe(user.Id, "Bolognese",
            [RecipeIngredient.Create(pasta, 500), RecipeIngredient.Create(mince, 400)], cookedGrams: 1200, servings: 4);
        var othersFood = Food.Create(other.Id, "Other", null, Nutrients.Create(100, 1, 1, 1));
        await TestData.Save(db, async ctx =>
        {
            var repo = new FoodRepository(ctx);
            foreach (var f in new[] { pasta, mince, recipe, othersFood }) await repo.Save(f);
        });

        await using var ctx = db.NewDomainContext();
        var repo = new FoodRepository(ctx);
        var loaded = (await repo.ById(recipe.Id)).Value;

        Assert.True(loaded.IsRecipe);
        Assert.Equal(recipe.Ingredients, loaded.Ingredients);
        Assert.Equal((1200m, 4), (loaded.CookedGrams!.Value, loaded.RecipeServings!.Value));
        Assert.Equal(recipe.Per100G, loaded.Per100G);
        Assert.Equal(recipe.Servings, loaded.Servings);
        Assert.Empty((await repo.ById(pasta.Id)).Value.Ingredients);
        Assert.Equal([pasta.Id, mince.Id],
            (await repo.WithIds(user.Id, [pasta.Id, mince.Id, othersFood.Id])).Select(f => f.Id).OrderBy(id => id == mince.Id));
    }

    [SkippableFact]
    public async Task Saved_meal_round_trips_its_items_and_is_listed_per_user_by_name()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var yoghurt = Food.Create(user.Id, "Yoghurt", "Farm", Nutrients.Create(60, 10, 4, 0.2m));
        var day = FoodDay.Create(user.Id, new DateOnly(2026, 12, 5));
        var fromFood = day.LogFood(null, yoghurt, 250, "pot", 2);
        var quick = day.QuickAdd(null, "Coffee", Nutrients.Create(5, 0, 1, 0));
        var meal = SavedMeal.Create(user.Id, "Usual breakfast", [MealItem.From(fromFood), MealItem.From(quick)]);
        await TestData.Save(db, async ctx =>
        {
            var repo = new SavedMealRepository(ctx);
            await repo.Save(meal);
            await repo.Save(SavedMeal.Create(user.Id, "Another", [MealItem.From(quick)]));
            await repo.Save(SavedMeal.Create(other.Id, "Theirs", [MealItem.From(quick)]));
        });

        await using var ctx = db.NewDomainContext();
        var repo = new SavedMealRepository(ctx);
        var loaded = (await repo.ById(meal.Id)).Value;

        Assert.Equal(meal.Items, loaded.Items);
        Assert.Equal(meal.Totals, loaded.Totals);
        Assert.Equal(["Another", "Usual breakfast"], (await repo.ForUser(user.Id)).Select(m => m.Name));
    }

    [SkippableFact]
    public async Task Expenditure_history_round_trips_and_says_who_needs_calculating()
    {
        db.SkipIfUnavailable();
        var (fresh, _) = await TestData.SeedUserWithExercise(db);
        var (stale, _) = await TestData.SeedUserWithExercise(db);
        var (old, _) = await TestData.SeedUserWithExercise(db);
        var (newcomer, _) = await TestData.SeedUserWithExercise(db);
        var (nothingLogged, _) = await TestData.SeedUserWithExercise(db);
        var today = new DateTime(2026, 12, 6, 0, 0, 0, DateTimeKind.Utc);
        var estimates = new[]
        {
            ExpenditureEstimate.Create(new DateOnly(2026, 12, 5), 2_480, EstimateQuality.Medium),
            ExpenditureEstimate.Create(new DateOnly(2026, 12, 6), 2_510, EstimateQuality.High),
        };
        ExpenditureHistory Calculated(UserId user, DateTime at)
        {
            var h = ExpenditureHistory.Create(user);
            h.Replace(estimates, at);
            return h;
        }
        var freshHistory = Calculated(fresh.Id, today.AddHours(2));
        var staleHistory = Calculated(stale.Id, today.AddHours(2));
        staleHistory.MarkStale();
        var newcomerDay = FoodDay.Create(newcomer.Id, new DateOnly(2026, 12, 6));
        newcomerDay.QuickAdd(null, "Toast", Nutrients.Create(300, 10, 40, 8));
        await TestData.Save(db, async ctx =>
        {
            var repo = new ExpenditureHistoryRepository(ctx);
            await repo.Save(freshHistory);
            await repo.Save(staleHistory);
            await repo.Save(Calculated(old.Id, today.AddDays(-1)));
            await new FoodDayRepository(ctx).Save(newcomerDay);
        });

        await using var ctx = db.NewDomainContext();
        var repo = new ExpenditureHistoryRepository(ctx);
        var loaded = (await repo.ForUser(fresh.Id))!;
        var due = await repo.NeedingCalculation([fresh.Id, stale.Id, old.Id, newcomer.Id, nothingLogged.Id], today, 10);

        Assert.Equal(estimates, loaded.Estimates);
        Assert.False(loaded.IsStale);
        Assert.Equal(today.AddHours(2), loaded.CalculatedAt);
        Assert.Equal(new DateOnly(2026, 12, 6), loaded.On(new DateOnly(2026, 12, 20))!.Date);
        Assert.Equal(new[] { stale.Id, old.Id, newcomer.Id }.OrderBy(id => id.Value), due.OrderBy(id => id.Value));
        Assert.Single(await repo.NeedingCalculation([stale.Id, old.Id, newcomer.Id], today, 1));
    }

    [SkippableFact]
    public async Task Nutrition_targets_round_trip_and_are_found_per_user()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        await TestData.Save(db, ctx => new NutritionTargetsRepository(ctx).Save(NutritionTargets.Create(user.Id, 2400, 170, 260, 75)));

        await using var ctx = db.NewDomainContext();
        var loaded = await new NutritionTargetsRepository(ctx).ForUser(user.Id);

        Assert.Equal((2400, 170, 260, 75), (loaded!.Kcal, loaded.ProteinG, loaded.CarbsG, loaded.FatG));
    }

    [SkippableFact]
    public async Task Daily_activity_round_trips_and_is_found_by_source_and_external_id()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 11);
        var activity = DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "act-1", 9500, 512.3m, 7400.5m, 14, 62);
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(activity));

        await using var ctx = db.NewDomainContext();
        var loaded = await new DailyActivityRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Garmin, "act-1");

        Assert.NotNull(loaded);
        Assert.Equal(activity.Id, loaded.Id);
        Assert.Equal(day, loaded.Date);
        Assert.Equal(HealthDataSource.Garmin, loaded.Source);
        Assert.Equal((9500, 512.3m, 7400.5m, 14, 62), (loaded.Steps, loaded.ActiveKcal, loaded.DistanceM, loaded.Floors, loaded.ActiveMinutes));
        Assert.Null(await new DailyActivityRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Polar, "act-1"));
    }

    [SkippableFact]
    public async Task Daily_activity_with_the_same_source_and_external_id_violates_the_unique_index_and_can_be_updated_instead()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 11);
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "dup", steps: 1000)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Garmin, "dup", steps: 2000))));

        // The same external id from another source is a different record.
        await TestData.Save(db, ctx => new DailyActivityRepository(ctx).Save(
            DailyActivity.Create(user.Id, day, HealthDataSource.Polar, "dup", steps: 3000)));

        // An importer finds the existing record and updates it.
        await TestData.Save(db, async ctx =>
        {
            var repo = new DailyActivityRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Garmin, "dup");
            Assert.NotNull(existing);
            existing.Update(4000, null, null, null, null);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        var all = await new DailyActivityRepository(ctx).ForUser(user.Id, day, day);
        Assert.Equal(2, all.Count);
        Assert.Equal(4000, all.Single(a => a.Source == HealthDataSource.Garmin).Steps);
    }

    [SkippableFact]
    public async Task Daily_activity_is_filtered_per_user_by_inclusive_date_range()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var days = Enumerable.Range(1, 5).Select(i => new DateOnly(2026, 11, i)).ToArray();
        await TestData.Save(db, async ctx =>
        {
            var repo = new DailyActivityRepository(ctx);
            foreach (var d in days.Reverse())
                await repo.Save(DailyActivity.Create(user.Id, d, HealthDataSource.Garmin, $"a-{d:dd}", steps: 1000));
            await repo.Save(DailyActivity.Create(other.Id, days[2], HealthDataSource.Garmin, "other", steps: 1));
        });

        await using var ctx = db.NewDomainContext();
        var found = await new DailyActivityRepository(ctx).ForUser(user.Id, days[1], days[3]);

        Assert.Equal([days[1], days[2], days[3]], found.Select(a => a.Date));
    }

    [SkippableFact]
    public async Task Sleep_session_round_trips_with_its_wake_date()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var start = new DateTime(2026, 11, 10, 22, 30, 0, DateTimeKind.Utc);
        var end = new DateTime(2026, 11, 11, 6, 10, 0, DateTimeKind.Utc);
        var sleep = SleepSession.Create(user.Id, HealthDataSource.Oura, "sl-1", start, end, 60, 430,
            awakeMin: 30, lightMin: 250, deepMin: 80, remMin: 100, efficiencyPct: 93.5m, score: 84);
        await TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(sleep));

        await using var ctx = db.NewDomainContext();
        var repo = new SleepSessionRepository(ctx);
        var loaded = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Oura, "sl-1");

        Assert.NotNull(loaded);
        Assert.Equal(start, loaded.StartUtc);
        Assert.Equal(end, loaded.EndUtc);
        Assert.Equal(60, loaded.UtcOffsetMinutes);
        Assert.Equal(new DateOnly(2026, 11, 11), loaded.Date);
        Assert.Equal((430, 30, 250, 80, 100), (loaded.AsleepMin, loaded.AwakeMin, loaded.LightMin, loaded.DeepMin, loaded.RemMin));
        Assert.Equal((93.5m, 84), (loaded.EfficiencyPct, loaded.Score));
        Assert.Single(await repo.ForUser(user.Id, new DateOnly(2026, 11, 11), new DateOnly(2026, 11, 11)));
        Assert.Empty(await repo.ForUser(user.Id, new DateOnly(2026, 11, 10), new DateOnly(2026, 11, 10)));
    }

    [SkippableFact]
    public async Task Sleep_session_with_the_same_source_and_external_id_violates_the_unique_index()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var start = new DateTime(2026, 11, 10, 22, 30, 0, DateTimeKind.Utc);
        var end = start.AddHours(8);
        await TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(
            SleepSession.Create(user.Id, HealthDataSource.Oura, "dup", start, end, 60, 400)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new SleepSessionRepository(ctx).Save(
            SleepSession.Create(user.Id, HealthDataSource.Oura, "dup", start, end, 60, 410))));

        await TestData.Save(db, async ctx =>
        {
            var repo = new SleepSessionRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Oura, "dup");
            Assert.NotNull(existing);
            existing.Update(start, end, 60, 440);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        var loaded = await new SleepSessionRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Oura, "dup");
        Assert.Equal(440, loaded!.AsleepMin);
    }

    [SkippableFact]
    public async Task Heart_metrics_round_trip_and_are_filtered_by_date_range()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var d1 = new DateOnly(2026, 11, 1);
        var d2 = new DateOnly(2026, 11, 8);
        await TestData.Save(db, async ctx =>
        {
            var repo = new HeartMetricsRepository(ctx);
            await repo.Save(HeartMetrics.Create(user.Id, d2, HealthDataSource.Whoop, "h2", 49, 71.2m, 97m, 14.5m, 0.35m));
            await repo.Save(HeartMetrics.Create(user.Id, d1, HealthDataSource.Whoop, "h1", restingHr: 51));
        });

        await using var ctx = db.NewDomainContext();
        var repo = new HeartMetricsRepository(ctx);

        Assert.Equal([d1, d2], (await repo.ForUser(user.Id, d1, d2)).Select(h => h.Date));
        Assert.Equal([d2], (await repo.ForUser(user.Id, d2, d2)).Select(h => h.Date));
        var loaded = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "h2");
        Assert.NotNull(loaded);
        Assert.Equal((49, 71.2m, 97m, 14.5m, 0.35m), (loaded.RestingHr, loaded.HrvRmssdMs, loaded.SpO2Pct, loaded.RespiratoryRate, loaded.SkinTempDeltaC));
    }

    [SkippableFact]
    public async Task Heart_metrics_with_the_same_source_and_external_id_violate_the_unique_index()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var day = new DateOnly(2026, 11, 1);
        await TestData.Save(db, ctx => new HeartMetricsRepository(ctx).Save(
            HeartMetrics.Create(user.Id, day, HealthDataSource.Whoop, "dup", restingHr: 50)));

        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, ctx => new HeartMetricsRepository(ctx).Save(
            HeartMetrics.Create(user.Id, day, HealthDataSource.Whoop, "dup", restingHr: 55))));

        await TestData.Save(db, async ctx =>
        {
            var repo = new HeartMetricsRepository(ctx);
            var existing = await repo.BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "dup");
            Assert.NotNull(existing);
            existing.Update(53, null, null, null, null);
            await repo.Save(existing);
        });

        await using var ctx = db.NewDomainContext();
        Assert.Equal(53, (await new HeartMetricsRepository(ctx).BySourceAndExternalId(user.Id, HealthDataSource.Whoop, "dup"))!.RestingHr);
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

    [SkippableFact]
    public async Task Year_in_review_deliveries_are_remembered_once_per_user_and_year_and_opted_in_users_are_found()
    {
        db.SkipIfUnavailable();
        var optedIn = TestData.NewUser();
        optedIn.UpdatePreferences(new PreferenceChanges { YearInReviewEmail = true });
        var other = TestData.NewUser();
        await TestData.Save(db, async ctx =>
        {
            await new UserRepository(ctx).Save(optedIn);
            await new UserRepository(ctx).Save(other);
        });

        await using (var ctx = db.NewDomainContext())
        {
            var found = (await new UserRepository(ctx).OptedInToYearInReviewEmail()).Select(u => u.Id).ToList();
            Assert.Contains(optedIn.Id, found);
            Assert.DoesNotContain(other.Id, found);
        }

        await TestData.Save(db, ctx => new YearInReviewDeliveryRepository(ctx).Save(YearInReviewDelivery.Create(optedIn.Id, 2026, DateTime.UtcNow)));

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new YearInReviewDeliveryRepository(ctx);
            Assert.Contains(optedIn.Id, await repo.SentTo(2026));
            Assert.DoesNotContain(optedIn.Id, await repo.SentTo(2025));
            Assert.DoesNotContain(other.Id, await repo.SentTo(2026));
        }

        // The unique index is the last line of defence against a second mark for the same user and year.
        await Assert.ThrowsAsync<DbUpdateException>(() =>
            TestData.Save(db, ctx => new YearInReviewDeliveryRepository(ctx).Save(YearInReviewDelivery.Create(optedIn.Id, 2026, DateTime.UtcNow))));
    }

    private static string PreferencesJsonSnapshot(UserPreferences p) =>
        System.Text.Json.JsonSerializer.Serialize(p with { MutedInsightTopics = p.MutedInsightTopics.Order().ToHashSet() });
}
