using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Fetches the track (route and heart rate) of workouts that came from a recording app without one: accepted from the
/// inbox before tracks were fetched there, or imported while the app refused the request. Each is asked for once; a
/// failed request is tried again on a later run. A few per run, because the app's rate limit is shared with new activities.
/// </summary>
public sealed class BackfillActivityTracks(
    IUnitOfWork uow,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ILogger<BackfillActivityTracks> logger
) : IScheduledJob
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);
    /// <summary>Over all users. Two requests each, well within Strava's 100 reads per 15 minutes and 1000 a day.</summary>
    public const int MaxPerRun = 5;

    public string Name => "activity-track-backfill";

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var bySource = sources.Where(s => s.RecordsTracks).ToDictionary(s => s.Name);
        var left = MaxPerRun;
        foreach (var conn in await uow.Repo<IActivitySourceConnectionRepository>().All(ct))
        {
            if (left == 0) break;
            if (!bySource.TryGetValue(conn.Source, out var source) || conn.InboxMode == InboxMode.Off) continue;
            if (!await ActivitySourceLookup.Enabled(source, uow, conn.UserId)) continue;

            var workouts = await uow.Repo<ILoggedWorkoutRepository>().WithoutTrack(conn.UserId, source.Name, left, ct);
            if (workouts.Count == 0) continue;
            try
            {
                var token = await importer.EnsureValidToken(source, conn, uow, ct);
                foreach (var workout in workouts)
                {
                    left--;
                    try
                    {
                        await importer.FillTrack(source, token, workout, uow, ct);
                    }
                    catch (Exception ex) when (ex is not (OperationCanceledException or ActivitySourceRateLimitedException))
                    {
                        logger.LogWarning(ex, "Could not fetch the track of workout {WorkoutId}", workout.Id);
                    }
                }
            }
            catch (ActivitySourceRateLimitedException)
            {
                return;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Track backfill from {Source} failed for user {UserId}", conn.Source, conn.UserId);
            }
        }
    }
}
