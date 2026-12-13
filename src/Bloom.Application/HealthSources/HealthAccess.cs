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

internal static class HealthSync
{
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
        return imported;
    }
}
