using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Health;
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
    IHealthChangeInbox inbox,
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

        // Everything at once is Bloom's own queued backfill: it also moves the sync mark.
        if (n.Data == HealthData.All)
        {
            await HealthSync.CatchUp(conn.Value, importService, uow, ct);
            await QueueHeartRateHistory(conn.Value, ct);
            return new HandleHealthChangeOutput(HealthChangeOutcome.Imported);
        }

        if (n.Data == HealthData.HeartRateHistory)
        {
            var older = n.To.AddDays(-HistoryChunkDays);
            await importService.ImportHeartRateHistory(conn.Value, older < n.From ? n.From : older.AddDays(1), n.To, uow, ct);
            // shortcut: the queue is in memory, so a restart stops the history; reconnecting resumes it (stored days are skipped).
            if (older >= n.From) inbox.Enqueue(n with { To = older });
            return new HandleHealthChangeOutput(HealthChangeOutcome.Imported);
        }

        // Other deletes (a day's steps) are re-read: the day then carries the source's new total.
        var imported = await importService.Import(conn.Value, n.From.AddDays(-1), n.To.AddDays(1), n.Data, uow, ct);
        await uow.Do(ct);
        return new HandleHealthChangeOutput(imported == HealthImportResult.None
            ? HealthChangeOutcome.NothingToDo
            : HealthChangeOutcome.Imported);
    }

    /// <summary>History is fetched a month per queued step, so memory stays flat and other notifications get their turn.</summary>
    private const int HistoryChunkDays = 30;

    /// <summary>Raw samples from before the recent window, back to the first day with steps (no steps: nothing was worn).</summary>
    private async Task QueueHeartRateHistory(ActivitySourceConnection conn, CancellationToken ct)
    {
        var origin = sources.Named(conn.Source).Origin;
        var days = await uow.Repo<IDailyActivityRepository>().BySource(conn.UserId, origin, ct);
        var to = HealthAccess.Today().AddDays(-HealthDataImporter.HeartRateBackfillDays - 1);
        if (days.Count == 0 || days.Min(d => d.Date) > to) return;
        inbox.Enqueue(new HealthChange(conn.Source, conn.ExternalAccountId, HealthData.HeartRateHistory, false, null,
            days.Min(d => d.Date), to, "heart-rate-history"));
    }
}
