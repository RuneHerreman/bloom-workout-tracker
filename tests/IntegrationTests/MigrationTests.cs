using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace IntegrationTests;

[Collection(PostgresCollection.Name)]
public sealed class MigrationTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task All_migrations_apply_to_an_empty_database()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();
        Assert.Empty(await ctx.Database.GetPendingMigrationsAsync());
    }

    [SkippableFact]
    public void Model_has_no_changes_missing_a_migration()
    {
        db.SkipIfUnavailable();
        using var ctx = db.NewDomainContext();
        Assert.False(ctx.Database.HasPendingModelChanges(),
            "The EF model changed without a migration. Run: dotnet ef migrations add <Name> " +
            "--project src/Bloom.Infrastructure --startup-project src/Bloom.Main --context PostgresDomainDbContext");
    }

    [SkippableFact]
    public async Task Entries_logged_at_a_meal_keep_everything_but_the_meal()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"meals_{Guid.NewGuid():N}");
        var migrator = ctx.GetService<IMigrator>();
        var before = ctx.Database.GetMigrations().Single(m => m.EndsWith("_FasterFoodLogging", StringComparison.Ordinal));
        await migrator.MigrateAsync(before);

        var user = TestData.NewUser();
        var bread = Food.Create(user.Id, "Bread", null, Nutrients.Create(250, 10, 40, 4));
        var day = FoodDay.Create(user.Id, new DateOnly(2026, 12, 1));
        var first = day.LogFood(null, bread, 60);
        var second = day.QuickAdd(null, "Restaurant", Nutrients.Create(900, 40, 80, 40));
        await SaveUserBeforeTimeZones(ctx, user);
        await new FoodDayRepository(ctx).Save(day);
        await ctx.SaveChangesAsync();
        // As #107 stored them: every entry had a meal.
        await ctx.Database.ExecuteSqlRawAsync("""
            UPDATE "FoodDays" SET "Entries" = (SELECT jsonb_agg(e || '{{"Meal":"Dinner"}}'::jsonb) FROM jsonb_array_elements("Entries") e)
            """);

        await migrator.MigrateAsync();

        var meals = await ctx.Database.SqlQueryRaw<int>(
            """SELECT count(*)::int AS "Value" FROM "FoodDays", jsonb_array_elements("Entries") e WHERE e ? 'Meal'""").SingleAsync();
        Assert.Equal(0, meals);
        ctx.ChangeTracker.Clear();
        var loaded = await new FoodDayRepository(ctx).OnDate(user.Id, day.Date);
        Assert.Equal([first.Id, second.Id], loaded!.Entries.Select(e => e.Id));
        Assert.Equal(day.Totals, loaded.Totals);
        await ctx.Database.EnsureDeletedAsync();
    }

    [SkippableFact]
    public async Task Targets_set_before_the_check_in_apply_from_the_start()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"targets_{Guid.NewGuid():N}");
        var migrator = ctx.GetService<IMigrator>();
        var before = ctx.Database.GetMigrations().Single(m => m.EndsWith("_ExpenditureEstimate", StringComparison.Ordinal));
        await migrator.MigrateAsync(before);

        var user = TestData.NewUser();
        await SaveUserBeforeTimeZones(ctx, user);
        // As #107 stored them: one set of targets, no date.
        await ctx.Database.ExecuteSqlAsync($"""
            INSERT INTO "NutritionTargets" ("Id", "UserId", "Kcal", "ProteinG", "CarbsG", "FatG", "UpdatedAt")
            VALUES ({Guid.NewGuid()}, {user.Id.Value}, 2400, 170, 260, 75, {DateTime.UtcNow})
            """);

        await migrator.MigrateAsync();

        ctx.ChangeTracker.Clear();
        var targets = await new NutritionTargetsRepository(ctx).ForUser(user.Id);
        var only = Assert.Single(targets!.History);
        Assert.Equal((DateOnly.MinValue, 2400, 170, 260, 75), (only.From, only.Kcal, only.ProteinG, only.CarbsG, only.FatG));
        Assert.Equal(2400, targets.On(new DateOnly(2020, 1, 1))!.Kcal);
        await ctx.Database.EnsureDeletedAsync();
    }

    [SkippableFact]
    public async Task Entries_logged_before_imports_read_as_logged_in_Bloom()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"imported_{Guid.NewGuid():N}");
        await ctx.Database.MigrateAsync();

        var user = TestData.NewUser();
        var day = FoodDay.Create(user.Id, new DateOnly(2026, 12, 1));
        var entry = day.QuickAdd(null, "Restaurant", Nutrients.Create(900, 40, 80, 40));
        await new UserRepository(ctx).Save(user);
        await new FoodDayRepository(ctx).Save(day);
        await ctx.SaveChangesAsync();
        // As entries were stored before #68: no Imported flag in the JSON.
        await ctx.Database.ExecuteSqlRawAsync("""
            UPDATE "FoodDays" SET "Entries" = (SELECT jsonb_agg(e - 'Imported') FROM jsonb_array_elements("Entries") e)
            """);

        ctx.ChangeTracker.Clear();
        var loaded = await new FoodDayRepository(ctx).OnDate(user.Id, day.Date);
        Assert.False(Assert.Single(loaded!.Entries).Imported);
        Assert.True(loaded.HasOwnEntries);
        Assert.Equal(entry.Id, loaded.Entries[0].Id);
        await ctx.Database.EnsureDeletedAsync();
    }

    [SkippableFact]
    public async Task Existing_custom_exercises_get_their_first_muscle_as_main()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"main_muscles_{Guid.NewGuid():N}");
        var migrator = ctx.GetService<IMigrator>();
        var before = ctx.Database.GetMigrations().Single(m => m.EndsWith("_GenericFoodLocalName", StringComparison.Ordinal));
        await migrator.MigrateAsync(before);

        var user = TestData.NewUser();
        await SaveUserBeforeLanguages(ctx, user);
        var exercise = Exercise.CreateCustom(user.Id, "Chest Row", "Pull.", ExerciseType.Strength, ["Mid back", "Lats", "Biceps"]);
        // The current model also writes a discipline, which this schema doesn't have yet.
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Exercises" ADD COLUMN "Discipline" text""");
        await new ExerciseRepository(ctx).Save(exercise);
        await ctx.SaveChangesAsync();
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Exercises" DROP COLUMN "Discipline" """);
        // As stored before #298: muscles without a main flag.
        await ctx.Database.ExecuteSqlRawAsync("""
            UPDATE "Exercises" SET "TargetMuscles" = (SELECT jsonb_agg(m - 'IsMain') FROM jsonb_array_elements("TargetMuscles") m)
            """);

        await migrator.MigrateAsync();

        ctx.ChangeTracker.Clear();
        var loaded = (await new ExerciseRepository(ctx).ById(exercise.Id)).Value;
        Assert.Equal(["Mid back"], loaded.MainMuscles);
        Assert.Equal(["Mid back", "Lats", "Biceps"], loaded.TargetMuscles.Select(m => m.Value));
        await ctx.Database.EnsureDeletedAsync();
    }

    [SkippableFact]
    public async Task Google_Health_connections_become_activity_source_connections_with_readable_tokens()
    {
        db.SkipIfUnavailable();
        await using var ctx = await db.NewDomainContextOnDatabase($"google_{Guid.NewGuid():N}");
        var migrator = ctx.GetService<IMigrator>();
        var before = ctx.Database.GetMigrations().Single(m => m.EndsWith("_ActivityInbox", StringComparison.Ordinal));
        await migrator.MigrateAsync(before);

        var user = TestData.NewUser();
        await SaveUserBeforeTimeZones(ctx, user);
        // As the old GoogleHealthConnections table held them: tokens protected under Google's own purpose.
        var legacy = db.DataProtection.CreateProtector("GoogleHealth.Tokens");
        var access = legacy.Protect("g-access");
        var refresh = legacy.Protect("g-refresh");
        var id = Guid.NewGuid();
        await ctx.Database.ExecuteSqlAsync($"""
            INSERT INTO "GoogleHealthConnections"
                ("Id", "UserId", "HealthUserId", "AccessToken", "RefreshToken", "ExpiresAt", "ConnectedAt", "LastSyncedAt", "SubscriptionId",
                 "ExerciseMode", "ExerciseMinMinutes", "ExerciseCategoryRules")
            VALUES ({id}, {user.Id.Value}, 'hu-42', {access}, {refresh}, {DateTime.UtcNow.AddHours(1)}, {DateTime.UtcNow}, {DateTime.UtcNow}, 'bloom-sub',
                    'Auto', 30, 'running,strength')
            """);

        await migrator.MigrateAsync();

        ctx.ChangeTracker.Clear();
        var moved = (await new ActivitySourceConnectionRepository(ctx).ByExternalAccount("google-health", "hu-42")).Value;
        Assert.Equal((id, user.Id), (moved.Id.Value, moved.UserId));
        Assert.Equal(("g-access", "g-refresh", "bloom-sub"), (moved.AccessToken, moved.RefreshToken, moved.SubscriptionId));
        Assert.Equal((InboxMode.Auto, 30, "Google Health"), (moved.InboxMode, moved.InboxMinMinutes, moved.AccountName));
        Assert.Equal(["running", "strength"], moved.InboxCategoryList);
        // Its health-data sync keeps the old cursor; the workout sync starts afresh and asks about overlaps with the person's own log.
        Assert.NotNull(moved.HealthSyncedAt);
        Assert.Null(moved.LastSyncedAt);
        Assert.True(moved.InboxReviewOverlaps);
        Assert.Null(await ctx.Database.SqlQueryRaw<string>("""SELECT to_regclass('"GoogleHealthConnections"')::text AS "Value" """).SingleAsync());
        await ctx.Database.EnsureDeletedAsync();
    }

    /// <summary>
    /// Saves a user into a schema from before "Users"."TimeZone" (and so before "Language"): today's model writes both
    /// columns, so they exist just for the insert and are gone again when the migrations run.
    /// </summary>
    private static async Task SaveUserBeforeTimeZones(DbContext ctx, User user)
    {
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Users" ADD COLUMN "TimeZone" character varying(64)""");
        await SaveUserBeforeLanguages(ctx, user);
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Users" DROP COLUMN "TimeZone" """);
    }

    /// <summary>The same for a schema that has time zones but no "Users"."Language" yet (and so none of the later columns).</summary>
    private static async Task SaveUserBeforeLanguages(DbContext ctx, User user)
    {
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Users" ADD COLUMN "Language" character varying(8), ADD COLUMN "GearLimits" jsonb, ADD COLUMN "SickQuestionAnsweredOn" date""");
        await new UserRepository((DomainDbContext)ctx).Save(user);
        await ctx.SaveChangesAsync();
        await ctx.Database.ExecuteSqlRawAsync("""ALTER TABLE "Users" DROP COLUMN "Language", DROP COLUMN "GearLimits", DROP COLUMN "SickQuestionAnsweredOn" """);
    }
}
