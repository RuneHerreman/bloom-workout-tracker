using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace Bloom.Application.HealthSources;

internal static class HealthAccess
{
    /// <summary>Health data is a module: when it's off Bloom imports nothing (and deletes nothing).</summary>
    public static async Task<bool> HealthDataOn(IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        return user.HasValue && user.Value.Preferences.HealthDataModule;
    }

    /// <summary>Our id for a person's webhook subscription: fits the 35 characters sources allow.</summary>
    public static string SubscriptionId(UserId userId) => $"bloom-{userId.Value:N}"[..34];

    public static DateOnly Today() => DateOnly.FromDateTime(DateTime.UtcNow);
}

/// <summary>When and how a health connection catches up: shared by "Sync now", opening the app and the auto-sync.</summary>
public static class HealthSync
{
    // Like the workout sync (SyncActivities.Due): when nothing pushes, catching up a few minutes after the last time
    // costs a handful of requests (Google allows 300 a minute per person); while the source pushes changes this is only
    // the safety net for a lost notification.
    public static readonly TimeSpan Cooldown = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan CooldownWhilePushed = TimeSpan.FromHours(6);

    /// <summary>How long the history queued on connecting may take before a catch-up redoes it (the queue is in memory: a restart loses it).</summary>
    public static readonly TimeSpan BackfillGrace = TimeSpan.FromHours(1);

    /// <summary>
    /// Whether a catch-up is due. Never synced only after <see cref="BackfillGrace"/>: until then the history queued on
    /// connecting (<see cref="Backfill"/>) is still running, and a second copy would only compete with it.
    /// </summary>
    public static bool Due(ActivitySourceConnection conn, DateTime now) => conn.HealthSyncedAt is { } last
        ? now - last >= (conn.SubscriptionId is not null ? CooldownWhilePushed : Cooldown)
        : now - conn.ConnectedAt >= BackfillGrace;

    /// <summary>A queued "catch this connection up", for work too slow for a web request (the whole history takes minutes).</summary>
    public static HealthChange Backfill(ActivitySourceConnection conn) => new(conn.Source, conn.ExternalAccountId, HealthData.All, false, null,
        HealthDataImporter.HistoryStart, HealthAccess.Today(), "backfill");

    /// <summary>From a few days before the last sync (or all history) up to today.</summary>
    public static async Task<HealthImportResult> CatchUp(ActivitySourceConnection conn, HealthDataImporter importService, IUnitOfWork uow, CancellationToken ct)
    {
        // A day past UTC: east of it, "today" has started before UTC gets there.
        var today = HealthAccess.Today().AddDays(1);
        var from = conn.HealthSyncedAt is { } last ? DateOnly.FromDateTime(last).AddDays(-HealthDataImporter.OverlapDays) : HealthDataImporter.HistoryStart;

        var imported = await importService.Import(conn, from, today, HealthData.All, uow, ct);
        conn.MarkHealthSynced(DateTime.UtcNow);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        await importService.BackfillSleepStages(conn, uow, ct);
        await importService.BackfillActiveMinutes(conn, uow, ct);
        return imported;
    }
}
