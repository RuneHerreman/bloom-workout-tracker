using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

public sealed record HandleGoogleHealthNotificationInput(GoogleHealthNotification Notification);

public enum GoogleHealthNotificationOutcome
{
    /// <summary>Unknown person, a data type Bloom doesn't read, or health data turned off.</summary>
    Ignored,
    Imported,
    Deleted,
    NothingToDo,
}

public sealed record HandleGoogleHealthNotificationOutput(GoogleHealthNotificationOutcome Outcome);

/// <summary>
/// Applies one webhook notification. The payload only says what changed and when; the data is re-fetched from the
/// API for those dates (a day either side, for nights that cross midnight and late daily values).
/// </summary>
public class HandleGoogleHealthNotification(
    IUnitOfWork uow,
    GoogleHealthImportService importService,
    ILogger<HandleGoogleHealthNotification> logger
) : IUseCase<HandleGoogleHealthNotificationInput, HandleGoogleHealthNotificationOutput>
{
    public async Task<HandleGoogleHealthNotificationOutput> Execute(HandleGoogleHealthNotificationInput input, CancellationToken ct = default)
    {
        var n = input.Notification;
        var what = GoogleHealthMapping.DataOf(n.DataType);
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByExternalAccount(GoogleHealthSource.Name, n.HealthUserId, ct);
        if (what == GoogleHealthData.None || !conn.HasValue || !await GoogleHealthAccess.HealthDataOn(uow, conn.Value.UserId))
        {
            logger.LogDebug("Ignoring Google Health {DataType} notification", n.DataType);
            return new HandleGoogleHealthNotificationOutput(GoogleHealthNotificationOutcome.Ignored);
        }

        if (string.Equals(n.Operation, "DELETE", StringComparison.OrdinalIgnoreCase) && what == GoogleHealthData.Sleep && n.RecordId is { } recordId)
        {
            var removed = await GoogleHealthImportService.RemoveSleep(conn.Value.UserId, recordId, uow, ct);
            await uow.Do(ct);
            return new HandleGoogleHealthNotificationOutput(removed ? GoogleHealthNotificationOutcome.Deleted : GoogleHealthNotificationOutcome.NothingToDo);
        }

        // Other deletes (a day's steps) are re-read: the day then carries Google's new total.
        var imported = await importService.Import(conn.Value, n.From.AddDays(-1), n.To.AddDays(1), what, uow, ct);
        await uow.Do(ct);
        return new HandleGoogleHealthNotificationOutput(imported == GoogleHealthImportResult.None
            ? GoogleHealthNotificationOutcome.NothingToDo
            : GoogleHealthNotificationOutcome.Imported);
    }
}
