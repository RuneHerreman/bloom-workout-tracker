using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Vendors;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.PostgreSql;

namespace IntegrationTests;

/// <summary>
/// One throwaway PostgreSQL (same major as production and CI) per test run, migrated with the real migrations.
/// Tests talk to it through the real adapters: PostgresDomainDbContext, the EF repositories and the query objects.
///
/// Needs Docker. Locally the tests skip when Docker is not reachable; on CI (env CI=true) they fail instead,
/// so a broken runner can never silently skip them.
/// </summary>
public sealed class PostgresFixture : IAsyncLifetime
{
    private PostgreSqlContainer? _container;
    private IServiceProvider _services = null!;
    private IConfiguration _configuration = null!;

    public string? SkipReason { get; private set; }

    /// <summary>Connection string of the container's default database.</summary>
    public string ConnectionString => _container?.GetConnectionString() ?? throw new InvalidOperationException("Postgres is not running.");

    public async Task InitializeAsync()
    {
        try
        {
            _container = new PostgreSqlBuilder("postgres:16").Build();
            await _container.StartAsync();
        }
        catch (Exception ex) when (!IsCi)
        {
            SkipReason = $"Docker is not available, skipping Postgres integration tests ({ex.GetType().Name}: {ex.Message})";
            return;
        }

        _configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:ConnectionString"] = _container.GetConnectionString(),
                ["Database:Username"] = "",
                ["Database:Password"] = "",
            })
            .Build();

        var services = new ServiceCollection();
        services.AddDataProtection().UseEphemeralDataProtectionProvider();
        _services = services.BuildServiceProvider();

        await using var ctx = NewDomainContext();
        await ctx.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        if (_container is not null) await _container.DisposeAsync();
    }

    /// <summary>A fresh context per unit of work, like one HTTP request in the app.</summary>
    /// <summary>The Data Protection provider the contexts encrypt tokens with.</summary>
    public IDataProtectionProvider DataProtection => _services.GetRequiredService<IDataProtectionProvider>();

    public DomainDbContext NewDomainContext() => new PostgresDomainDbContext(_services, _configuration);

    /// <summary>A context on another (empty) database in the same container, e.g. to migrate it step by step.</summary>
    public async Task<DomainDbContext> NewDomainContextOnDatabase(string database)
    {
        if (!database.All(c => char.IsAsciiLetterOrDigit(c) || c == '_')) throw new ArgumentException("Letters, digits and _ only.", nameof(database));
        // A database name can't be a parameter; it is checked above.
        var create = $"CREATE DATABASE \"{database}\"";
        await using (var ctx = NewDomainContext())
            await ctx.Database.ExecuteSqlRawAsync(create);
        return NewDomainContextOn(database);
    }

    /// <summary>A context on another database that already exists in the container, such as the API's.</summary>
    public DomainDbContext NewDomainContextOn(string database)
    {
        var connection = new Npgsql.NpgsqlConnectionStringBuilder(ConnectionString) { Database = database }.ConnectionString;
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:ConnectionString"] = connection,
                ["Database:Username"] = "",
                ["Database:Password"] = "",
            })
            .Build();
        return new PostgresDomainDbContext(_services, configuration);
    }

    public QueryDbContext NewQueryContext() => new PostgresQueryDbContext(_configuration);

    public void SkipIfUnavailable() => Skip.If(SkipReason is not null, SkipReason);

    private static bool IsCi => string.Equals(Environment.GetEnvironmentVariable("CI"), "true", StringComparison.OrdinalIgnoreCase);
}

[CollectionDefinition(Name)]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture>
{
    public const string Name = "Postgres";
}
