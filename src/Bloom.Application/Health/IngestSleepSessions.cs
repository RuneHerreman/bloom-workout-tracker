using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Health;

/// <summary>
/// One sleep from a client. Start and end carry their UTC offset (e.g. <c>2026-12-04T23:30:00+01:00</c>); the end's
/// offset decides which local date you woke up on. Time asleep defaults to light + deep + REM when those are given,
/// otherwise to the whole session minus time awake.
/// </summary>
public sealed record SleepSessionRecordInput(
    string? Source,
    string? ExternalId,
    DateTimeOffset Start,
    DateTimeOffset End,
    int? AsleepMin = null,
    int? AwakeMin = null,
    int? LightMin = null,
    int? DeepMin = null,
    int? RemMin = null,
    decimal? EfficiencyPct = null,
    int? Score = null
)
{
    internal int AsleepOrDerived()
    {
        if (AsleepMin is { } asleep) return asleep;
        if (LightMin is not null || DeepMin is not null || RemMin is not null)
            return (LightMin ?? 0) + (DeepMin ?? 0) + (RemMin ?? 0);
        return (int)(End - Start).TotalMinutes - (AwakeMin ?? 0);
    }

    internal int UtcOffsetMinutes => (int)End.Offset.TotalMinutes;
}

public sealed record IngestSleepSessionsInput(IReadOnlyList<SleepSessionRecordInput> Records);

public sealed record IngestSleepSessionsOutput(HealthIngestOutput Result);

/// <summary>
/// Stores a batch of sleep sessions (nights and naps). Idempotent on (source, external id); invalid records are
/// reported by index and the rest is stored.
/// </summary>
public class IngestSleepSessions(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<IngestSleepSessions> logger
) : IUseCase<IngestSleepSessionsInput, IngestSleepSessionsOutput>
{
    public async Task<IngestSleepSessionsOutput> Execute(IngestSleepSessionsInput input, CancellationToken ct = default)
    {
        HealthIngest.EnsureBatchSize(input.Records.Count);
        var userId = currentUser.UserId;
        await HealthIngest.EnsureHealthDataOn(uow, userId);
        var repo = uow.Repo<ISleepSessionRepository>();

        var result = await HealthIngest.Upsert(input.Records, r => r.Source, r => r.ExternalId,
            new HealthIngest.Store<SleepSessionRecordInput, SleepSession>(
                (source, ids) => repo.BySourceAndExternalIds(userId, source, ids, ct),
                s => s.ExternalId,
                (r, source, externalId) =>
                {
                    if (r.End.Offset.Ticks % TimeSpan.TicksPerMinute != 0)
                        throw new InvalidHealthRecordException("The end time's UTC offset must be whole minutes.");
                    HealthIngest.ValidateDate(SleepSession.WakeDate(r.End.UtcDateTime, r.UtcOffsetMinutes));
                    return SleepSession.Create(userId, source, externalId, r.Start.UtcDateTime, r.End.UtcDateTime,
                        r.UtcOffsetMinutes, r.AsleepOrDerived(), r.AwakeMin, r.LightMin, r.DeepMin, r.RemMin, r.EfficiencyPct, r.Score);
                },
                (s, r) => s.Update(r.Start.UtcDateTime, r.End.UtcDateTime, r.UtcOffsetMinutes, r.AsleepOrDerived(),
                    r.AwakeMin, r.LightMin, r.DeepMin, r.RemMin, r.EfficiencyPct, r.Score),
                repo.Save));

        await uow.Do(ct);
        logger.LogInformation("Sleep sessions ingested | User: {UserId} - Created: {Created} - Updated: {Updated} - Failed: {Failed}",
            userId, result.Created, result.Updated, result.Failures.Count);
        return new IngestSleepSessionsOutput(result);
    }
}
