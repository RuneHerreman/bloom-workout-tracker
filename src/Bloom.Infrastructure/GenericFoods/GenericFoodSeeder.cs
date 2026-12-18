using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Generic foods are seed data: after startup (the migrations have run), every configured USDA download that isn't in
/// <see cref="GenericFoodImport"/> yet, or all of them when the table is empty, is downloaded and imported, one at a
/// time and streamed. A failure is logged and tried again on the next start; search works meanwhile without them.
/// </summary>
public sealed class GenericFoodSeeder(
    IServiceScopeFactory scopes, IHttpClientFactory http, IOptions<GenericFoodSeedOptions> options, ILogger<GenericFoodSeeder> logger)
    : BackgroundService
{
    public const string HttpClientName = nameof(GenericFoodSeeder);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Seed) return;
        // Let the API come up and serve first.
        await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
        try
        {
            await SeedMissing(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Generic foods not seeded; trying again on the next start");
        }
    }

    public async Task SeedMissing(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        var empty = !await context.GenericFoods.AnyAsync(ct);
        var done = empty ? [] : (await context.GenericFoodImports.Select(i => i.File).ToListAsync(ct)).ToHashSet();
        var missing = options.Value.Sources.Where(url => !done.Contains(FileName(url))).ToList();
        if (missing.Count == 0) return;

        var importer = scope.ServiceProvider.GetRequiredService<GenericFoodImporter>();
        foreach (var url in missing)
        {
            var temp = Path.Combine(Path.GetTempPath(), $"bloom-{Guid.NewGuid():N}{Path.GetExtension(FileName(url))}");
            try
            {
                logger.LogInformation("Seeding generic foods | Downloading {File}", FileName(url));
                using (var response = await http.CreateClient(HttpClientName).GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct))
                {
                    response.EnsureSuccessStatusCode();
                    await using var file = File.Create(temp);
                    await response.Content.CopyToAsync(file, ct);
                }
                var count = await importer.ImportFdcFile(temp, FileName(url), ct);
                logger.LogInformation("Seeded generic foods | File: {File} - Foods: {Count}", FileName(url), count);
            }
            finally
            {
                try { File.Delete(temp); } catch (IOException) { /* temp dir: cleaned up eventually */ }
            }
        }
    }

    private static string FileName(string url) => Path.GetFileName(new Uri(url).AbsolutePath);
}
