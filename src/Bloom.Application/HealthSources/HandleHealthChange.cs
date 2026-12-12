using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

public sealed record HandleHealthChangeInput(HealthChange Notification);

public enum HealthChangeOutcome
{
    /// <summary>Unknown person, a data type Bloom doesn't read, or health data turned off.</summary>
    Ignored,
    Imported,
    Deleted,
    NothingToDo,
}

public sealed record HandleHealthChangeOutput(HealthChangeOutcome Outcome);

/// <summary>
/// Applies one webhook notification. The payload only says what changed and when; the data is re-fetched from the
/// source for those dates (a day either side, for nights that cross midnight and late daily values).
/// </summary>
public class HandleHealthChange(
    IUnitOfWork uow,
    IEnumerable<IHealthDataSource> sources,
    HealthDataImporter importService,
    ILogger<HandleHealthChange> logger
) : IUseCase<HandleHealthChangeInput, HandleHealthChangeOutput>
{
    public async Task<HandleHealthChangeOutput> Execute(HandleHealthChangeInput input, CancellationToken ct = default)
    {
        var n = input.Notification;
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByExternalAccount(n.Source, n.ExternalAccountId, ct);
        if (n.Data == HealthData.None || !conn.HasValue || !await HealthAccess.HealthDataOn(uow, conn.Value.UserId))
        {
            logger.LogDebug("Ignoring {Source} {DataType} notification", n.Source, n.DataType);
            return new HandleHealthChangeOutput(HealthChangeOutcome.Ignored);
        }

        if (n.Deleted && n.Data == HealthData.Sleep && n.RecordId is { } recordId)
        {
            var removed = await HealthDataImporter.RemoveSleep(sources.Named(n.Source).Origin, conn.Value.UserId, recordId, uow, ct);
            await uow.Do(ct);
            return new HandleHealthChangeOutput(removed ? HealthChangeOutcome.Deleted : HealthChangeOutcome.NothingToDo);
        }

        // Other deletes (a day's steps) are re-read: the day then carries the source's new total.
        var imported = await importService.Import(conn.Value, n.From.AddDays(-1), n.To.AddDays(1), n.Data, uow, ct);
        await uow.Do(ct);
        return new HandleHealthChangeOutput(imported == HealthImportResult.None
            ? HealthChangeOutcome.NothingToDo
            : HealthChangeOutcome.Imported);
    }
}
