using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Health;

/// <summary>One day of movement totals from a client. Every metric is optional, but at least one is needed.</summary>
public sealed record DailyActivityRecordInput(
    string? Source,
    string? ExternalId,
    DateOnly Date,
    int? Steps = null,
    decimal? ActiveKcal = null,
    decimal? DistanceM = null,
    int? Floors = null,
    int? ActiveMinutes = null,
    int? VigorousMinutes = null,
    int? LightMinutes = null
);

public sealed record IngestDailyActivityInput(IReadOnlyList<DailyActivityRecordInput> Records);

public sealed record IngestDailyActivityOutput(HealthIngestOutput Result);

/// <summary>
/// Stores a batch of daily activity pushed by a script, shortcut or bridge app. Posting the same (source, external id)
/// again replaces that day's values; invalid records are reported by index and the rest is stored.
/// </summary>
public class IngestDailyActivity(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<IngestDailyActivity> logger
) : IUseCase<IngestDailyActivityInput, IngestDailyActivityOutput>
{
    public async Task<IngestDailyActivityOutput> Execute(IngestDailyActivityInput input, CancellationToken ct = default)
    {
        HealthIngest.EnsureBatchSize(input.Records.Count);
        var userId = currentUser.UserId;
        await HealthIngest.EnsureHealthDataOn(uow, userId);
        var repo = uow.Repo<IDailyActivityRepository>();

        var result = await HealthIngest.Upsert(input.Records, r => r.Source, r => r.ExternalId,
            new HealthIngest.Store<DailyActivityRecordInput, DailyActivity>(
                (source, ids) => repo.BySourceAndExternalIds(userId, source, ids, ct),
                a => a.ExternalId,
                (r, source, externalId) =>
                {
                    HealthIngest.ValidateDate(r.Date);
                    return DailyActivity.Create(userId, r.Date, source, externalId, r.Steps, r.ActiveKcal, r.DistanceM, r.Floors, r.ActiveMinutes, r.VigorousMinutes, r.LightMinutes);
                },
                (a, r) => a.Update(r.Steps, r.ActiveKcal, r.DistanceM, r.Floors, r.ActiveMinutes, r.VigorousMinutes, r.LightMinutes),
                repo.Save));

        await uow.Do(ct);
        logger.LogInformation("Daily activity ingested | User: {UserId} - Created: {Created} - Updated: {Updated} - Failed: {Failed}",
            userId, result.Created, result.Updated, result.Failures.Count);
        return new IngestDailyActivityOutput(result);
    }
}
