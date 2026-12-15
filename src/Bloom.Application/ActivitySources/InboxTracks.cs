using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Gets the GPS track an inbox activity still owes its workout (<see cref="InboxActivity.TrackPending"/>). The inbox only
/// knows there is one; the source is asked when the activity is logged, and again by <see cref="AttachInboxTracks"/>
/// when that failed.
/// </summary>
public class InboxTracks(
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    WorkoutRouteSync routes,
    ILogger<InboxTracks> logger)
{
    /// <summary>Someone is waiting for their workout to be logged: a source slower than this is asked again later.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromSeconds(8);

    /// <summary>
    /// The activity's track; empty when there is none (any more). Null when it can't be had now (source unreachable, not
    /// connected, or switched off), so it's worth another try. Never throws for that: a missing route is no reason not to log.
    /// </summary>
    public async Task<IReadOnlyList<ActivityTrackPoint>?> Fetch(IUnitOfWork uow, InboxActivity item, CancellationToken ct)
    {
        if (!item.HasTrack) return [];
        if (sources.FirstOrDefault(s => s.Name == item.Source) is not { } source || !await ActivitySourceLookup.Enabled(source, uow, item.UserId)) return null;
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(item.UserId, item.Source, ct);
        if (!connection.HasValue) return null;

        using var patience = CancellationTokenSource.CreateLinkedTokenSource(ct);
        patience.CancelAfter(Patience);
        try
        {
            // The refreshed token is saved with the request's own token: giving up halfway would lose it.
            var token = await importer.EnsureValidToken(source, connection.Value, uow, ct);
            return await source.GetTrack(token, ToActivity(item), patience.Token);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Could not fetch the track of {Source} activity {ActivityId}; trying again later", item.Source, item.ActivityId);
            return null;
        }
    }

    /// <summary>
    /// Puts the track on the workout's one cardio exercise and settles the activity. A workout that has no place for it
    /// (no cardio, several, or a file of the person's own) is left as it is. Saved, not yet committed.
    /// Returns whether the workout got a route.
    /// </summary>
    public async Task<bool> Attach(IUnitOfWork uow, InboxActivity item, LoggedWorkout workout, CancellationToken ct)
    {
        if (!item.TrackPending) return false;
        var attached = false;
        if (workout.CanTakeTrack)
        {
            if (await Fetch(uow, item, ct) is not { } track) return false;
            attached = track.Count > 0 && workout.AttachTrack(await ActivityWorkoutMapper.BuildGpx(item.Name, track));
        }
        if (attached)
        {
            await uow.Repo<ILoggedWorkoutRepository>().Save(workout);
            await routes.Sync(uow, workout, ct);
        }
        item.SettleTrack();
        await uow.Repo<IInboxActivityRepository>().Save(item);
        return attached;
    }

    internal static SourceActivity ToActivity(InboxActivity item) =>
        new(item.ActivityId, item.Name, item.Exercise, item.StartedAt, item.ElapsedSeconds, item.MovingSeconds, item.DistanceMeters);
}
