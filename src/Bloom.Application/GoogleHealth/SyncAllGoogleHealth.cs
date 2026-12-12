using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

public sealed record SyncAllGoogleHealthInput;

/// <param name="Skipped">Connections of people with health data turned off.</param>
public sealed record SyncAllGoogleHealthOutput(int Synced, int Skipped, int Failed);

/// <summary>
/// The daily fallback behind webhooks: catches every connection up, so a missed or expired notification still
/// arrives within a day. One failing connection (e.g. revoked access) doesn't stop the others.
/// </summary>
public class SyncAllGoogleHealth(
    IUnitOfWork uow,
    GoogleHealthImportService importService,
    ILogger<SyncAllGoogleHealth> logger
) : IUseCase<SyncAllGoogleHealthInput, SyncAllGoogleHealthOutput>
{
    public async Task<SyncAllGoogleHealthOutput> Execute(SyncAllGoogleHealthInput input, CancellationToken ct = default)
    {
        int synced = 0, skipped = 0, failed = 0;
        foreach (var conn in await uow.Repo<IActivitySourceConnectionRepository>().BySource(GoogleHealthSource.Name, ct))
        {
            if (!await GoogleHealthAccess.HealthDataOn(uow, conn.UserId))
            {
                skipped++;
                continue;
            }
            try
            {
                await GoogleHealthSync.CatchUp(conn, importService, uow, ct);
                synced++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failed++;
                logger.LogWarning(ex, "Daily Google Health sync failed | User: {UserId}", conn.UserId);
            }
        }
        logger.LogInformation("Daily Google Health sync | Synced: {Synced} - Skipped: {Skipped} - Failed: {Failed}", synced, skipped, failed);
        return new SyncAllGoogleHealthOutput(synced, skipped, failed);
    }
}
