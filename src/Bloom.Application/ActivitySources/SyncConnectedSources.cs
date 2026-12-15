using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public sealed record SyncConnectedSourcesInput;

/// <param name="Activities">Workouts brought in (logged, or waiting in the inbox), also those a health source recorded.</param>
/// <param name="HealthRecords">Days of steps, nights, heart readings, weigh-ins and meals brought in.</param>
/// <param name="Reconnect">Sources that refused Bloom's access, with what to tell the person.</param>
public sealed record SyncConnectedSourcesOutput(int Activities, int HealthRecords, IReadOnlyList<SourceToReconnect> Reconnect);

public sealed record SourceToReconnect(string Source, string Message);

/// <summary>
/// What the app asks for when it opens or comes back to the front: every connected source, workouts and health data,
/// each only when its throttle says so (<see cref="SyncActivities.Due"/>, <see cref="HealthSync.Due"/>), so opening the
/// app often stays cheap. A source that fails doesn't stop the others; one that refused access is named in the answer.
/// "Sync now" on a connection still syncs that one at once.
/// </summary>
public class SyncConnectedSources(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> activitySources,
    IEnumerable<IHealthDataSource> healthSources,
    ActivityImporter activityImporter,
    HealthDataImporter healthImporter,
    ILogger<SyncConnectedSources> logger
) : IUseCase<SyncConnectedSourcesInput, SyncConnectedSourcesOutput>
{
    public async Task<SyncConnectedSourcesOutput> Execute(SyncConnectedSourcesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var reconnect = new List<SourceToReconnect>();
        int activities = 0, health = 0;
        var now = DateTime.UtcNow;

        // Health first: for a source that is both (Google Health) that brings its workouts too, so the workout sync
        // after it finds them already there.
        var healthOn = await HealthAccess.HealthDataOn(uow, currentUser.UserId);
        foreach (var source in healthSources)
        {
            var conn = await repo.ByUserId(currentUser.UserId, source.Name, ct);
            if (!healthOn || !conn.HasValue || !HealthSync.Due(conn.Value, now)) continue;
            var imported = HealthImportResult.None;
            await Guarded(source.Name, reconnect, async () => { imported = await HealthSync.CatchUp(conn.Value, healthImporter, uow, ct); return 0; });
            activities += imported.Exercise;
            health += imported.Steps + imported.Sleep + imported.Heart + imported.Body + imported.Food;
        }

        foreach (var source in activitySources)
        {
            var conn = await repo.ByUserId(currentUser.UserId, source.Name, ct);
            if (!conn.HasValue || !SyncActivities.Due(source, conn.Value, now)) continue;
            if (!await ActivitySourceLookup.Enabled(source, uow, currentUser.UserId)) continue;
            activities += await Guarded(source.Name, reconnect, () => activityImporter.CatchUp(source, conn.Value, uow, ct));
        }

        if (activities + health > 0)
            logger.LogInformation("Sync on open for user {UserId}: {Activities} activities, {Health} health records", currentUser.UserId, activities, health);
        return new SyncConnectedSourcesOutput(activities, health, reconnect.DistinctBy(r => r.Source).ToList());
    }

    private async Task<int> Guarded(string source, List<SourceToReconnect> reconnect, Func<Task<int>> sync)
    {
        try
        {
            return await sync();
        }
        catch (Exception ex) when (ex is ActivitySourceAccessRevokedException or HealthSourceReconnectRequiredException)
        {
            reconnect.Add(new SourceToReconnect(source, ex.Message));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Sync on open from {Source} failed for user {UserId}", source, currentUser.UserId);
        }
        return 0;
    }
}
