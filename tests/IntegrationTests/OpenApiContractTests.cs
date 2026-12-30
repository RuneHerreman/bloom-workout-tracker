using System.Text.Json;
using System.Text.Json.Nodes;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace IntegrationTests;

/// <summary>
/// The frontend's API types are generated from <c>frontend/bloom/openapi.json</c> (openapi-typescript).
/// This boots the real API and checks that file still matches what the backend serves, so a backend
/// change that alters the contract cannot land without regenerating the frontend types.
///
/// After an intended API change: run this test with UPDATE_OPENAPI=1, then <c>npm run api:types</c>
/// in frontend/bloom, and commit both files.
/// </summary>
[Collection(PostgresCollection.Name)]
public class OpenApiContractTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Committed_openapi_document_matches_the_api()
    {
        db.SkipIfUnavailable();

        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        var served = Normalize(await client.GetStringAsync("/openapi/v1.json"));

        var path = Path.Combine(RepoRoot(), "frontend", "bloom", "openapi.json");
        if (Environment.GetEnvironmentVariable("UPDATE_OPENAPI") == "1")
        {
            await File.WriteAllTextAsync(path, served);
            return;
        }

        var committed = File.Exists(path) ? Normalize(await File.ReadAllTextAsync(path)) : "";
        Assert.True(committed == served,
            "frontend/bloom/openapi.json is out of date with the API. Regenerate it: run this test with " +
            "UPDATE_OPENAPI=1, then `npm run api:types` in frontend/bloom, and commit both files.");
    }

    [SkippableFact]
    public async Task Every_activity_source_resolves_from_the_running_app()
    {
        db.SkipIfUnavailable();

        await using var factory = new BloomApiFactory(db);
        using var scope = factory.Services.CreateScope();
        var names = scope.ServiceProvider.GetServices<Bloom.Application.Contracts.Ports.IActivitySource>().Select(s => s.Name).Order().ToList();
        Assert.Equal(["google-health", "intervals-icu", "strava"], names);
    }

    [Fact]
    public async Task Intervals_icu_takes_a_personal_api_key_without_any_setup()
    {
        await using var factory = new BloomApiFactory(db);
        Assert.True(factory.Services.GetRequiredService<IOptions<IntervalsIcuOptions>>().Value.ApiKeysEnabled);
    }

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true, IndentSize = 2 };

    /// <summary>Stable formatting: two-space indent, LF line endings, trailing newline.</summary>
    private static string Normalize(string json) =>
        JsonNode.Parse(json)!.ToJsonString(Indented).ReplaceLineEndings("\n") + "\n";

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "BloomWorkoutTracker.slnx"))) return dir.FullName;
        throw new InvalidOperationException("Could not find the repository root (BloomWorkoutTracker.slnx).");
    }
}
