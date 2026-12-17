using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;

namespace IntegrationTests;

/// <summary>
/// The real API (Bloom.Main) in Development mode, on its own database in the shared Postgres container
/// so the development seed (exercise catalogue and seed user) can't collide with other tests.
/// </summary>
internal sealed class BloomApiFactory(PostgresFixture db, Action<IWebHostBuilder>? configure = null) : WebApplicationFactory<Program>
{
    /// <summary>The development seed user (DomainDbSeeder.SeedDevelopmentData), as used by the e2e suite.</summary>
    public const string SeedEmail = "frans.appelmans@gmail.com";
    public const string SeedPassword = "test";

    /// <summary>The API's own database in the test container.</summary>
    public const string Database = "bloom_api";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        var connection = new NpgsqlConnectionStringBuilder(db.ConnectionString) { Database = Database };
        builder.UseEnvironment("Development");
        builder.UseSetting("Database:Provider", "PostgreSQL");
        builder.UseSetting("Database:ConnectionString", connection.ConnectionString);
        builder.UseSetting("Database:Username", "");
        builder.UseSetting("Database:Password", "");
        builder.UseSetting("Jwt:Key", "integration-test-only-key-not-used-anywhere-else");
        builder.UseSetting("OpenFoodFacts:Enabled", "false");   // never call the real food database from tests
        builder.UseSetting("OpenMeteo:Enabled", "false");       // nor the weather API
        builder.UseSetting("GenericFoods:Seed", "false");       // never download the USDA datasets from tests
        configure?.Invoke(builder);
    }

    /// <summary>A client over https (the auth cookie is Secure) that keeps cookies between calls.</summary>
    public HttpClient NewClient() =>
        CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
}
