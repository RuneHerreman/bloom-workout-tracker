using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Routes;

public readonly record struct ActivityRouteId(Guid Value) : IEntityId;

/// <summary>
/// What Bloom worked out from a workout's GPX/TCX file: summary stats, resampled streams and a simplified polyline for
/// maps. It is derived data (the original file stays on the workout, so everything here can be rebuilt) and exists
/// once per workout, which is also how a route is addressed in the API: by its workout's id.
/// <see cref="SourceHash"/> and <see cref="Version"/> say what it was built from, so processing is idempotent: the same
/// file with the same algorithm version is never processed twice, and a newer version is picked up by the backfill.
/// </summary>
public class ActivityRoute : AggregateRoot<ActivityRouteId>
{
    /// <summary>Bump when the processing changes what it stores; the backfill then rebuilds older routes.</summary>
    public const int CurrentVersion = 1;

    public const int MaxFailureReasonLength = 300;

    public UserId UserId { get; private set; }
    public LoggedWorkoutId LoggedWorkoutId { get; private set; }
    /// <summary>The exercise the track belongs to (e.g. "Outdoor Run"), for filtering.</summary>
    public string Sport { get; private set; } = string.Empty;
    public DateTime StartedAt { get; private set; }
    public RouteStatus Status { get; private set; }
    public string? FailureReason { get; private set; }
    /// <summary>SHA-256 (hex) of the stored file the route was built from.</summary>
    public string SourceHash { get; private set; } = string.Empty;
    public int Version { get; private set; }
    public DateTime ProcessedAt { get; private set; }
    public RouteStats? Stats { get; private set; }
    /// <summary>Douglas-Peucker simplified track as a Google encoded polyline (precision 5).</summary>
    public string? Polyline { get; private set; }
    public RouteStreams? Streams { get; private set; }
    /// <summary>Moving time per heart-rate zone, as of the zones in <see cref="ZoneTimes.Fingerprint"/>; null until counted.</summary>
    public ZoneTimes? ZoneTimes { get; private set; }
    /// <summary>The fastest stretches inside the activity (see <see cref="ValueObjects.BestEfforts"/>); null until calculated.</summary>
    public BestEfforts? BestEfforts { get; private set; }

    private ActivityRoute() { }

    private ActivityRoute(ActivityRouteId id, UserId userId, LoggedWorkoutId workoutId) : base(id)
    {
        UserId = userId;
        LoggedWorkoutId = workoutId;
    }

    public static ActivityRoute CreateProcessed(
        UserId userId, LoggedWorkoutId workoutId, string sport, DateTime startedAt, string sourceHash, DateTime now,
        RouteStats stats, string polyline, RouteStreams streams)
    {
        var route = new ActivityRoute(EntityId.New<ActivityRouteId>(), userId, workoutId);
        route.Describe(sport, startedAt);
        route.MarkProcessed(sourceHash, now, stats, polyline, streams);
        return route;
    }

    public static ActivityRoute CreateUnprocessable(
        UserId userId, LoggedWorkoutId workoutId, string sport, DateTime startedAt, string sourceHash, DateTime now, string reason)
    {
        var route = new ActivityRoute(EntityId.New<ActivityRouteId>(), userId, workoutId);
        route.Describe(sport, startedAt);
        route.MarkUnprocessable(sourceHash, now, reason);
        return route;
    }

    /// <summary>Rebuilds the route from a (new) file; whatever failed before is forgotten.</summary>
    public void MarkProcessed(string sourceHash, DateTime now, RouteStats stats, string polyline, RouteStreams streams)
    {
        Asserts.EnsureNotEmpty(sourceHash);
        Asserts.EnsureNotEmpty(polyline);
        Status = RouteStatus.Processed;
        FailureReason = null;
        SourceHash = sourceHash;
        Version = CurrentVersion;
        ProcessedAt = now;
        Stats = stats;
        Polyline = polyline;
        Streams = streams;
        ZoneTimes = null; // counted from the old streams
        BestEfforts = null;
        ValidateState();
    }

    /// <summary>The file couldn't be read: keep the fact (so it isn't retried every run) and drop any older derivation.</summary>
    public void MarkUnprocessable(string sourceHash, DateTime now, string reason)
    {
        Asserts.EnsureNotEmpty(sourceHash);
        Status = RouteStatus.Unprocessable;
        FailureReason = reason.Length > MaxFailureReasonLength ? reason[..MaxFailureReasonLength] : reason;
        SourceHash = sourceHash;
        Version = CurrentVersion;
        ProcessedAt = now;
        Stats = null;
        Polyline = null;
        Streams = null;
        ZoneTimes = null;
        BestEfforts = null;
        ValidateState();
    }

    /// <summary>Stores the zone counting (null drops it, e.g. when the user removed their zones). Only a processed route has one.</summary>
    public void SetZoneTimes(ZoneTimes? zoneTimes)
    {
        if (zoneTimes is not null && Status != RouteStatus.Processed)
            throw new InvalidOperationException("Only a processed route has time in zone.");
        ZoneTimes = zoneTimes;
    }

    /// <summary>Stores the best efforts found in the streams (an empty list when there are none). Only a processed route has them.</summary>
    public void SetBestEfforts(BestEfforts? bestEfforts)
    {
        if (bestEfforts is not null && Status != RouteStatus.Processed)
            throw new InvalidOperationException("Only a processed route has best efforts.");
        BestEfforts = bestEfforts;
    }

    /// <summary>The workout was renamed to another exercise or moved in time; the track itself is unchanged.</summary>
    public void Describe(string sport, DateTime startedAt)
    {
        Asserts.EnsureNotEmpty(sport);
        Sport = sport;
        StartedAt = startedAt;
    }

    public bool IsUpToDate(string sourceHash) => SourceHash == sourceHash && Version >= CurrentVersion;

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Sport);
        if (Status == RouteStatus.Processed && (Stats is null || Polyline is null || Streams is null))
            throw new InvalidOperationException("A processed route has stats, a polyline and streams.");
        if (Status == RouteStatus.Unprocessable && string.IsNullOrWhiteSpace(FailureReason))
            throw new InvalidOperationException("An unprocessable route says why.");
    }
}
