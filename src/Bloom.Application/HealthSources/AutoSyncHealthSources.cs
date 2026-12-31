using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <param name="Skipped">Connections of people with health data turned off.</param>
public sealed record HealthAutoSyncResult(int Synced, int Skipped, int Failed, int Subscribed);

/// <summary>
/// Keeps every health connection up to date without anyone opening the app: each one follows <see cref="HealthSync.Due"/>
/// (every few minutes, or every 6 hours as the safety net while its source pushes changes). It also subscribes a
/// connection made before webhooks were turned on, since that only happens on connecting otherwise. One failing
/// connection (revoked access, a rate limit) doesn't stop the others.
/// </summary>
public sealed class AutoSyncHealthSources(
    IUnitOfWork uow,
    IEnumerable<IHealthDataSource> sources,
    HealthDataImporter importService,
    ReconnectEmails reconnectEmails,
    ILogger<AutoSyncHealthSources> logger
) : IScheduledJob
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    public string Name => "health-auto-sync";

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct) => await SyncAll(ct);

    public async Task<HealthAutoSyncResult> SyncAll(CancellationToken ct)
    {
        int synced = 0, skipped = 0, failed = 0, subscribed = 0;
        foreach (var source in sources)
        {
            var repo = uow.Repo<IActivitySourceConnectionRepository>();
            foreach (var connectionId in (await repo.BySource(source.Name, ct)).Select(c => c.Id).ToList())
            {
                // Each connection starts clean: what failed to save for one must not be saved along with the next.
                uow.Discard();
                if (await repo.ById(connectionId) is not { HasValue: true } found) continue;
                var conn = found.Value;
                if (!await HealthAccess.HealthDataOn(uow, conn.UserId))
                {
                    skipped++;
                    continue;
                }
                try
                {
                    if (conn.SubscriptionId is null && await Subscribe(source, conn, ct)) subscribed++;
                    if (!HealthSync.Due(conn, DateTime.UtcNow)) continue;
                    await HealthSync.CatchUp(conn, importService, uow, ct);
                    synced++;
                }
                catch (HealthSourceReconnectRequiredException ex)
                {
                    failed++;
                    logger.LogWarning(ex, "{Source} refused access | User: {UserId}", conn.Source, conn.UserId);
                    await reconnectEmails.SendFresh(connectionId, source.DisplayName, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    failed++;
                    logger.LogWarning(ex, "{Source} auto-sync failed | User: {UserId}", conn.Source, conn.UserId);
                }
            }
        }
        if (synced + failed + subscribed > 0)
            logger.LogInformation("Health auto-sync | Synced: {Synced} - Skipped: {Skipped} - Failed: {Failed} - Subscribed: {Subscribed}",
                synced, skipped, failed, subscribed);
        return new HealthAutoSyncResult(synced, skipped, failed, subscribed);
    }

    /// <summary>Null from the source means webhooks are off: nothing to do, and no request was made.</summary>
    private async Task<bool> Subscribe(IHealthDataSource source, ActivitySourceConnection conn, CancellationToken ct)
    {
        var id = await source.Subscribe(conn.ExternalAccountId, HealthAccess.SubscriptionId(conn.UserId), ct);
        if (id is null) return false;
        conn.SetSubscription(id);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return true;
    }
}
