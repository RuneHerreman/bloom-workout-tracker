using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace Bloom.Application.GoogleHealth;

internal static class GoogleHealthAccess
{
    /// <summary>Health data is a module: when it's off Bloom imports nothing (and deletes nothing).</summary>
    public static async Task<bool> HealthDataOn(IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        return user.HasValue && user.Value.Preferences.HealthDataModule;
    }

    /// <summary>Our id for a person's webhook subscription: fits Google's [a-z][a-z0-9-]{2,34}[a-z0-9].</summary>
    public static string SubscriptionId(UserId userId) => $"bloom-{userId.Value:N}"[..34];

    public static DateOnly Today() => DateOnly.FromDateTime(DateTime.UtcNow);
}

internal static class GoogleHealthSync
{
    /// <summary>From a few days before the last sync (or the backfill window) up to today.</summary>
    public static async Task<GoogleHealthImportResult> CatchUp(ActivitySourceConnection conn, GoogleHealthImportService importService, IUnitOfWork uow, CancellationToken ct)
    {
        var today = GoogleHealthAccess.Today();
        var earliest = today.AddDays(-GoogleHealthImportService.BackfillDays);
        var from = conn.HealthSyncedAt is { } last ? DateOnly.FromDateTime(last).AddDays(-GoogleHealthImportService.OverlapDays) : earliest;
        if (from < earliest) from = earliest;

        var imported = await importService.Import(conn, from, today, GoogleHealthData.All, uow, ct);
        conn.MarkHealthSynced(DateTime.UtcNow);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return imported;
    }
}
