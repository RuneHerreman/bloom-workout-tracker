using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <param name="Now">The person pressed "Sync now": ask the source even when it was asked a moment ago.</param>
public sealed record SyncActivitiesInput(string Source, bool Now = false);
public sealed record SyncActivitiesOutput(int Imported);

/// <summary>Imports the current user's new activities from one source (the app asks on load). Throttled, see <see cref="Due"/>.</summary>
public class SyncActivities(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ILogger<SyncActivities> logger
) : IUseCase<SyncActivitiesInput, SyncActivitiesOutput>
{
    // Skip when we synced recently, so app loads stay cheap and the source's API quota lasts. While the source pushes
    // activities itself a sync is only a safety net for missed events, so it can wait much longer.
    public static readonly TimeSpan Cooldown = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan CooldownWhilePushed = TimeSpan.FromHours(6);

    /// <remarks>Pushed: the source has one subscription for the whole app (Strava), or this person has their own (Google Health).</remarks>
    public static bool Due(IActivitySource source, ActivitySourceConnection conn, DateTime now) =>
        conn.LastSyncedAt is not { } last
        || now - last >= (source.PushesActivities || conn.SubscriptionId is not null ? CooldownWhilePushed : Cooldown);

    public async Task<SyncActivitiesOutput> Execute(SyncActivitiesInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        if (!connection.HasValue || (!input.Now && !Due(source, connection.Value, DateTime.UtcNow))) return new SyncActivitiesOutput(0);
        if (!await ActivitySourceLookup.Enabled(source, uow, currentUser.UserId)) return new SyncActivitiesOutput(0);

        var imported = await importer.CatchUp(source, connection.Value, uow, ct);
        logger.LogInformation("{Source} sync for user {UserId}: {Count} new activities", source.Name, currentUser.UserId, imported);
        return new SyncActivitiesOutput(imported);
    }
}
