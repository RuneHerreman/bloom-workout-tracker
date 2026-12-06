using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Health;

/// <summary>One weigh-in from a client (a smart scale bridge, a shortcut). The body log has one entry per day, so the date is the key.</summary>
public sealed record BodyMeasurementRecordInput(DateOnly Date, decimal WeightKg, decimal? BodyFatPct = null);

public sealed record IngestBodyMeasurementsInput(IReadOnlyList<BodyMeasurementRecordInput> Records);

public sealed record IngestBodyMeasurementsOutput(HealthIngestOutput Result);

/// <summary>
/// Adds a batch of weigh-ins to the body log. A day that came in through an import before is updated; a day you
/// logged yourself in Bloom wins and is skipped. Invalid records are reported by index and the rest is stored.
/// The latest day becomes your current weight, as when you log it by hand.
/// </summary>
public class IngestBodyMeasurements(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<IngestBodyMeasurements> logger
) : IUseCase<IngestBodyMeasurementsInput, IngestBodyMeasurementsOutput>
{
    public async Task<IngestBodyMeasurementsOutput> Execute(IngestBodyMeasurementsInput input, CancellationToken ct = default)
    {
        HealthIngest.EnsureBatchSize(input.Records.Count);
        var userId = currentUser.UserId;
        var userRepo = uow.Repo<IUserRepository>();
        var user = await userRepo.ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");

        var repo = uow.Repo<IBodyMeasurementRepository>();
        var days = (await repo.ForUser(userId, ct: ct)).ToDictionary(m => m.Date);

        int created = 0, updated = 0, skipped = 0;
        var failures = new List<HealthIngestFailure>();
        var saved = new HashSet<DateOnly>();

        for (var i = 0; i < input.Records.Count; i++)
        {
            var r = input.Records[i];
            try
            {
                BodyLog.Validate(r.Date, r.WeightKg, r.BodyFatPct);
                BodyMeasurement entry;
                if (days.TryGetValue(r.Date, out var existing))
                {
                    if (existing.Source == BodyMeasurementSource.Manual)
                    {
                        skipped++;
                        continue;
                    }
                    existing.Update(r.WeightKg, r.BodyFatPct);
                    entry = existing;
                    updated++;
                }
                else
                {
                    entry = BodyMeasurement.Create(userId, r.Date, r.WeightKg, r.BodyFatPct, BodyMeasurementSource.Import);
                    days[r.Date] = entry;
                    created++;
                }
                await repo.Save(entry);
                saved.Add(entry.Date);
            }
            catch (Exception ex) when (ex is ArgumentException or BloomGeneralException)
            {
                failures.Add(new HealthIngestFailure(i, null, ex.Message));
            }
        }

        // Only when this batch wrote the newest day of the log: back-filling history doesn't change today's weight.
        var newest = days.Count > 0 ? days.Values.MaxBy(m => m.Date) : null;
        if (newest is not null && saved.Contains(newest.Date))
        {
            user.Value.SyncWeight(newest.WeightKg);
            await userRepo.Save(user.Value);
        }

        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);
        logger.LogInformation("Body measurements ingested | User: {UserId} - Created: {Created} - Updated: {Updated} - Skipped: {Skipped} - Failed: {Failed}",
            userId, created, updated, skipped, failures.Count);
        return new IngestBodyMeasurementsOutput(new HealthIngestOutput(created, updated, skipped, failures));
    }
}
