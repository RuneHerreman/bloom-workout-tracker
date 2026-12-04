using Microsoft.EntityFrameworkCore;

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
}
