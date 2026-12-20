using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Brings new activities from every connected source into cardio without anyone opening the app. Each connection
/// follows the on-load sync's throttle (<see cref="SyncActivities.Due"/>), so where a source pushes activities
/// this is only the safety net. People with Cardio &amp; routes off are skipped; one failing connection
/// (revoked access, rate limit) doesn't stop the others.
/// </summary>
public sealed class AutoSyncActivities(
    IUnitOfWork uow,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ReconnectEmails reconnectEmails,
    ILogger<AutoSyncActivities> logger
) : IScheduledJob
{
    // shortcut: one fixed interval for every user; each poll costs at least one API call per connection, so with many
    // users on one source app make this configurable (or rely on webhooks) before its daily quota runs out.
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    public string Name => "activity-auto-sync";

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct) => await SyncAll(ct);

    /// <summary>Returns how many activities were imported.</summary>
    public async Task<int> SyncAll(CancellationToken ct)
    {
        var bySource = sources.ToDictionary(s => s.Name);
        var imported = 0;
        foreach (var conn in await uow.Repo<IActivitySourceConnectionRepository>().All(ct))
        {
            if (!bySource.TryGetValue(conn.Source, out var source)) continue;
            if (!SyncActivities.Due(source, conn, DateTime.UtcNow)) continue;
            if (!await ActivitySourceLookup.Enabled(source, uow, conn.UserId)) continue;

            try
            {
                imported += await importer.CatchUp(source, conn, uow, ct);
            }
            catch (ActivitySourceAccessRevokedException ex)
            {
                logger.LogWarning(ex, "{Source} refused access for user {UserId}", conn.Source, conn.UserId);
                await reconnectEmails.Send(conn, source.DisplayName, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Auto-sync from {Source} failed for user {UserId}", conn.Source, conn.UserId);
            }
        }

        if (imported > 0) logger.LogInformation("Auto-sync imported {Count} new activities", imported);
        return imported;
    }
}
