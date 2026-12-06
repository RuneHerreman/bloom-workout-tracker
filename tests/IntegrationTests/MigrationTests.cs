using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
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
        await new UserRepository(ctx).Save(user);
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
}
