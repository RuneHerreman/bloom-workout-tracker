using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <param name="Source">The archive's key ("apple-health").</param>
public sealed record RemoveHealthArchiveDataInput(string Source);

public sealed record RemoveHealthArchiveDataOutput(int Removed);

/// <summary>Takes out everything stored as coming from an export file's app: the undo of an upload.</summary>
public class RemoveHealthArchiveData(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IHealthArchive> archives,
    ILogger<RemoveHealthArchiveData> logger
) : IUseCase<RemoveHealthArchiveDataInput, RemoveHealthArchiveDataOutput>
{
    public async Task<RemoveHealthArchiveDataOutput> Execute(RemoveHealthArchiveDataInput input, CancellationToken ct = default)
    {
        var origin = archives.FirstOrDefault(a => a.Name == input.Source)?.Origin
            ?? throw new InvalidHealthRecordException("Unknown source.");
        var userId = currentUser.UserId;
        var removed = 0;

        var activities = uow.Repo<IDailyActivityRepository>();
        foreach (var record in await activities.BySource(userId, origin, ct)) { await activities.Remove(record); removed++; }
        var sleeps = uow.Repo<ISleepSessionRepository>();
        foreach (var record in await sleeps.BySource(userId, origin, ct)) { await sleeps.Remove(record); removed++; }
        var hearts = uow.Repo<IHeartMetricsRepository>();
        foreach (var record in await hearts.BySource(userId, origin, ct)) { await hearts.Remove(record); removed++; }

        if (origin == HealthDataSource.AppleHealth)
        {
            var body = uow.Repo<IBodyMeasurementRepository>();
            var mine = (await body.ForUser(userId, ct: ct)).Where(m => m.Source == BodyMeasurementSource.AppleHealth).ToList();
            foreach (var record in mine) { await body.Remove(record); removed++; }
            if (mine.Count > 0) await ExpenditureSync.MarkStale(uow, userId, ct);
        }

        await uow.Do(ct);
        logger.LogInformation("{Source} data removed | User: {UserId} - Records: {Removed}", input.Source, userId, removed);
        return new RemoveHealthArchiveDataOutput(removed);
    }
}
