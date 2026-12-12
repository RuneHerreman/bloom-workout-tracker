using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

public sealed record SyncAllHealthSourcesInput;

/// <param name="Skipped">Connections of people with health data turned off.</param>
public sealed record SyncAllHealthSourcesOutput(int Synced, int Skipped, int Failed);

/// <summary>
/// The daily fallback behind webhooks: catches every connection up, so a missed or expired notification still
/// arrives within a day. One failing connection (e.g. revoked access) doesn't stop the others.
/// </summary>
public class SyncAllHealthSources(
    IUnitOfWork uow,
    IEnumerable<IHealthDataSource> sources,
    HealthDataImporter importService,
    ILogger<SyncAllHealthSources> logger
) : IUseCase<SyncAllHealthSourcesInput, SyncAllHealthSourcesOutput>
{
    public async Task<SyncAllHealthSourcesOutput> Execute(SyncAllHealthSourcesInput input, CancellationToken ct = default)
    {
        int synced = 0, skipped = 0, failed = 0;
        var connections = new List<ActivitySourceConnection>();
        foreach (var source in sources)
            connections.AddRange(await uow.Repo<IActivitySourceConnectionRepository>().BySource(source.Name, ct));
        foreach (var conn in connections)
        {
            if (!await HealthAccess.HealthDataOn(uow, conn.UserId))
            {
                skipped++;
                continue;
            }
            try
            {
                await HealthSync.CatchUp(conn, importService, uow, ct);
                synced++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failed++;
                logger.LogWarning(ex, "Daily {Source} sync failed | User: {UserId}", conn.Source, conn.UserId);
            }
        }
        logger.LogInformation("Daily health source sync | Synced: {Synced} - Skipped: {Skipped} - Failed: {Failed}", synced, skipped, failed);
        return new SyncAllHealthSourcesOutput(synced, skipped, failed);
    }
}
