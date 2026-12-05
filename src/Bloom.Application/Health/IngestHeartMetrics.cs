using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Health;

/// <summary>One day of heart and recovery vitals from a client. Every metric is optional, but at least one is needed.</summary>
public sealed record HeartMetricsRecordInput(
    string? Source,
    string? ExternalId,
    DateOnly Date,
    int? RestingHr = null,
    decimal? HrvRmssdMs = null,
    decimal? SpO2Pct = null,
    decimal? RespiratoryRate = null,
    decimal? SkinTempDeltaC = null
);

public sealed record IngestHeartMetricsInput(IReadOnlyList<HeartMetricsRecordInput> Records);

public sealed record IngestHeartMetricsOutput(HealthIngestOutput Result);

/// <summary>
/// Stores a batch of daily heart metrics (resting HR, HRV, SpO2, …). Idempotent on (source, external id);
/// invalid records are reported by index and the rest is stored.
/// </summary>
public class IngestHeartMetrics(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<IngestHeartMetrics> logger
) : IUseCase<IngestHeartMetricsInput, IngestHeartMetricsOutput>
{
    public async Task<IngestHeartMetricsOutput> Execute(IngestHeartMetricsInput input, CancellationToken ct = default)
    {
        HealthIngest.EnsureBatchSize(input.Records.Count);
        var userId = currentUser.UserId;
        await HealthIngest.EnsureHealthDataOn(uow, userId);
        var repo = uow.Repo<IHeartMetricsRepository>();

        var result = await HealthIngest.Upsert(input.Records, r => r.Source, r => r.ExternalId,
            new HealthIngest.Store<HeartMetricsRecordInput, HeartMetrics>(
                (source, ids) => repo.BySourceAndExternalIds(userId, source, ids, ct),
                h => h.ExternalId,
                (r, source, externalId) =>
                {
                    HealthIngest.ValidateDate(r.Date);
                    return HeartMetrics.Create(userId, r.Date, source, externalId, r.RestingHr, r.HrvRmssdMs, r.SpO2Pct, r.RespiratoryRate, r.SkinTempDeltaC);
                },
                (h, r) => h.Update(r.RestingHr, r.HrvRmssdMs, r.SpO2Pct, r.RespiratoryRate, r.SkinTempDeltaC),
                repo.Save));

        await uow.Do(ct);
        logger.LogInformation("Heart metrics ingested | User: {UserId} - Created: {Created} - Updated: {Updated} - Failed: {Failed}",
            userId, result.Created, result.Updated, result.Failures.Count);
        return new IngestHeartMetricsOutput(result);
    }
}
