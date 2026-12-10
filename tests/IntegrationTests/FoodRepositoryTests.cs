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

/// <summary>Driven-adapter contract for the Food repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class FoodRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Food_round_trips_with_servings_and_is_searched_per_user_by_name_or_brand()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var (other, _) = await TestData.SeedUserWithExercise(db);
        var bread = Food.Create(user.Id, "Wholegrain bread", "Bakery 50%", Nutrients.Create(250, 10, 40, 4, 7,
                new Dictionary<string, decimal> { ["sodium"] = 450, ["b1_thiamine"] = 0.25m, ["sugars"] = 3.1m }),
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
        Assert.Equal(450m, loaded.Per100G["sodium"]);
        Assert.Equal(0.25m, loaded.Per100G["b1_thiamine"]);
        Assert.Empty((await repo.ById(skyr.Id)).Value.Per100G.Other);
        Assert.Equal(bread.Servings, loaded.Servings);
        Assert.Equal(["Skyr", "Wholegrain bread"], (await repo.ForUser(user.Id)).Select(f => f.Name));
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "BREAD")).Select(f => f.Name));
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "50%")).Select(f => f.Name));
        // Every word in the name or the brand, then typos forgiven when nothing matches as typed.
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "bread bakery")).Select(f => f.Name));
        Assert.Equal(["Skyr"], (await repo.ForUser(user.Id, "skur")).Select(f => f.Name));
        Assert.Equal(["Wholegrain bread"], (await repo.ForUser(user.Id, "wholegrian bred")).Select(f => f.Name));
        Assert.Empty(await repo.ForUser(user.Id, "pizza"));
        Assert.Equal(skyr.Id, (await repo.ByExternalId(user.Id, FoodSource.OpenFoodFacts, "5701234567890"))!.Id);
        Assert.Null(await repo.ByExternalId(other.Id, FoodSource.OpenFoodFacts, "5701234567890"));
    }

    [SkippableFact]
    public async Task Food_day_round_trips_its_entries_and_status()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var date = new DateOnly(2026, 12, 5);
        var bread = Food.Create(user.Id, "Bread", null,
            Nutrients.Create(250, 10, 40, 4, 7, new Dictionary<string, decimal> { ["sodium"] = 450 }), [ServingSize.Create("slice", 30)]);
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
            Assert.Equal(270m, e1.Nutrients["sodium"]); // 60 g of 450 mg per 100 g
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
    public async Task Nutrition_targets_round_trip_with_their_history_and_are_found_per_user()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var targets = NutritionTargets.Create(user.Id, new DateOnly(2026, 11, 1), 2400, 170, 260, 75);
        targets.Set(new DateOnly(2026, 12, 1), 2300, 170, 240, 70);
        await TestData.Save(db, ctx => new NutritionTargetsRepository(ctx).Save(targets));

        await using var ctx = db.NewDomainContext();
        var loaded = await new NutritionTargetsRepository(ctx).ForUser(user.Id);

        Assert.Equal(2, loaded!.History.Count);
        Assert.Equal(2400, loaded.On(new DateOnly(2026, 11, 30))!.Kcal);
        Assert.Equal((2300, 170, 240, 70), (loaded.Current.Kcal, loaded.Current.ProteinG, loaded.Current.CarbsG, loaded.Current.FatG));
    }

    [SkippableFact]
    public async Task A_training_day_split_round_trips_and_keeps_nutrient_targets_on_both_sides()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var targets = NutritionTargets.Create(user.Id, new DateOnly(2026, 11, 1), 2500, 160, 300, 70);
        targets.SetNutrients(new DateOnly(2026, 11, 1), [NutrientOverride.Create("vitamin_c", 200, null, false)]);
        await TestData.Save(db, ctx => new NutritionTargetsRepository(ctx).Save(targets));
        var day = new DateOnly(2026, 12, 1);
        await using (var edit = db.NewDomainContext())
        {
            var repo = new NutritionTargetsRepository(edit);
            var stored = (await repo.ForUser(user.Id))!;
            stored.SplitTraining(day, TrainingSplit.Create(10, 4));
            await repo.Save(stored);
            await edit.SaveChangesAsync();
        }

        await using var ctx = db.NewDomainContext();
        var loaded = (await new NutritionTargetsRepository(ctx).ForUser(user.Id))!;

        Assert.Equal((2750, 2167), (loaded.On(day, trainingDay: true)!.Kcal, loaded.On(day, trainingDay: false)!.Kcal));
        Assert.Equal(2500, loaded.On(day.AddDays(-1), trainingDay: true)!.Kcal);
        Assert.All(loaded.History, t => Assert.Equal("vitamin_c", Assert.Single(t.Nutrients).Key));
    }

    [SkippableFact]
    public async Task Goal_and_check_ins_round_trip_one_check_in_per_week()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var now = new DateTime(2026, 12, 7, 6, 0, 0, DateTimeKind.Utc);
        var monday = new DateOnly(2026, 12, 7);
        var suggestion = new CheckInSuggestion(2800, 2500, 2360, 175, 255, 65, FloorApplied: false, Limited: true);
        await TestData.Save(db, async ctx =>
        {
            await new NutritionGoalRepository(ctx).Save(
                NutritionGoal.Create(user.Id, WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.LowCarb, DayOfWeek.Monday, now));
            await new CheckInRepository(ctx).Save(CheckIn.Create(user.Id, monday.AddDays(-7), now.AddDays(-7), suggestion));
            await new CheckInRepository(ctx).Save(CheckIn.Create(user.Id, monday, now, suggestion));
        });

        await using (var ctx = db.NewDomainContext())
        {
            var goal = await new NutritionGoalRepository(ctx).ForUser(user.Id);
            Assert.Equal((WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.LowCarb, DayOfWeek.Monday),
                (goal!.Goal, goal.RatePct, goal.ProteinPerKg, goal.Split, goal.CheckInDay));
            Assert.Single(await new NutritionGoalRepository(ctx).ForUsers([user.Id]));

            var checkIns = new CheckInRepository(ctx);
            var latest = await checkIns.LatestPending(user.Id);
            Assert.Equal(monday, latest!.WeekStart);
            Assert.Equal((2360, 2500, true), (latest.Kcal, latest.PreviousKcal, latest.Limited));
            Assert.Equal(monday.AddDays(-7), (await checkIns.LastBefore(user.Id, monday))!.WeekStart);
            Assert.Contains(user.Id, await checkIns.UsersWithCheckIn([user.Id], monday));
            Assert.NotNull(await checkIns.ForWeek(user.Id, monday));
        }

        // A second check-in for the same week is refused by the database too.
        await Assert.ThrowsAnyAsync<Exception>(() => TestData.Save(db,
            ctx => new CheckInRepository(ctx).Save(CheckIn.Create(user.Id, monday, now, suggestion))));
    }

    [SkippableFact]
    public async Task Food_day_saved_before_the_nutrient_catalog_reads_without_other_nutrients()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        var date = new DateOnly(2026, 12, 6);
        var day = FoodDay.Create(user.Id, date);
        day.QuickAdd(null, "Restaurant", Nutrients.Create(900, 40, 80, 40));
        await TestData.Save(db, ctx => new FoodDayRepository(ctx).Save(day));
        // What an entry looked like before #NutrientCatalog: no "Other" in its nutrients.
        await using (var ctx = db.NewDomainContext())
        {
            var stripped = await ctx.Database.ExecuteSqlAsync($"""
                UPDATE "FoodDays" SET "Entries" = regexp_replace("Entries"::text, ',\s*"Other":\s*"(?:[^"\\]|\\.)*"', '', 'g')::jsonb
                WHERE "Id" = {day.Id.Value}
                """);
            Assert.Equal(1, stripped);
            var raw = await ctx.Database.SqlQuery<string>($"""SELECT "Entries"::text AS "Value" FROM "FoodDays" WHERE "Id" = {day.Id.Value}""").SingleAsync();
            Assert.DoesNotContain("Other", raw, StringComparison.Ordinal);
        }

        await using var after = db.NewDomainContext();
        var loaded = await new FoodDayRepository(after).OnDate(user.Id, date);
        var entry = Assert.Single(loaded!.Entries);
        Assert.Equal(900m, entry.Nutrients.Kcal);
        Assert.Empty(entry.Nutrients.Other);
    }
}
