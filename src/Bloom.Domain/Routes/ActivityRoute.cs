using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Routes;

public readonly record struct ActivityRouteId(Guid Value) : IEntityId;

/// <summary>
/// What Bloom worked out from a workout's GPX, TCX or FIT file: summary stats, resampled streams and a simplified polyline for
/// maps. It is derived data (the original file stays on the workout, so everything here can be rebuilt) and exists
/// once per workout, which is also how a route is addressed in the API: by its workout's id.
/// <see cref="SourceHash"/> and <see cref="Version"/> say what it was built from, so processing is idempotent: the same
/// file with the same algorithm version is never processed twice, and a newer version is picked up by the backfill.
/// </summary>
public class ActivityRoute : AggregateRoot<ActivityRouteId>
{
    /// <summary>Bump when the processing changes what it stores; the backfill then rebuilds older routes.</summary>
    public const int CurrentVersion = 4;

    public const int MaxFailureReasonLength = 300;

    public UserId UserId { get; private set; }
    public LoggedWorkoutId LoggedWorkoutId { get; private set; }
    /// <summary>The exercise of the workout whose file this route is built from: each exercise with a file has its own route.</summary>
    public int ExerciseOrder { get; private set; }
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
    /// <summary>Douglas-Peucker simplified track as a Google encoded polyline (precision 5); null for an activity without GPS.</summary>
    public string? Polyline { get; private set; }
    public RouteStreams? Streams { get; private set; }
    /// <summary>Where the heart rate in <see cref="Streams"/> came from when it is not the activity's own file (null = the file's own, or none).</summary>
    public HeartRateSource? HeartRateSource { get; private set; }
    /// <summary>When a source was last asked for heart rate for this activity and (maybe) found none; throttles the lookups.</summary>
    public DateTime? HeartRateLookedUpAt { get; private set; }
    /// <summary>The user's choice for this activity: fill gaps in its heart rate (true), never (false), or follow the setting (null).</summary>
    public bool? HeartRateGapFill { get; private set; }
    /// <summary>Moving time per heart-rate zone, as of the zones in <see cref="ZoneTimes.Fingerprint"/>; null until counted.</summary>
    public ZoneTimes? ZoneTimes { get; private set; }
    /// <summary>The fastest stretches inside the activity (see <see cref="ValueObjects.BestEfforts"/>); null until calculated.</summary>
    public BestEfforts? BestEfforts { get; private set; }

    /// <summary>The weather when it started; null until fetched, and for activities indoors or without a clock.</summary>
    public RouteWeather? Weather { get; private set; }
    /// <summary>When the weather was last asked for; throttles retries.</summary>
    public DateTime? WeatherLookedUpAt { get; private set; }

    /// <summary>Exercise names with one of these words happen indoors (or nowhere real): no weather for them.</summary>
    public static readonly IReadOnlyList<string> IndoorSportWords =
        ["indoor", "treadmill", "virtual", "stationary", "spinning", "rowing machine", "elliptical", "stair"];

    public static bool IsIndoorSport(string sport) => IndoorSportWords.Any(w => sport.Contains(w, StringComparison.OrdinalIgnoreCase));

    private ActivityRoute() { }

    private ActivityRoute(ActivityRouteId id, UserId userId, LoggedWorkoutId workoutId, int exerciseOrder) : base(id)
    {
        UserId = userId;
        LoggedWorkoutId = workoutId;
        ExerciseOrder = exerciseOrder;
    }

    public static ActivityRoute CreateProcessed(
        UserId userId, LoggedWorkoutId workoutId, string sport, DateTime startedAt, string sourceHash, DateTime now,
        RouteStats stats, string? polyline, RouteStreams streams, int exerciseOrder = 0)
    {
        var route = new ActivityRoute(EntityId.New<ActivityRouteId>(), userId, workoutId, exerciseOrder);
        route.Describe(sport, startedAt);
        route.MarkProcessed(sourceHash, now, stats, polyline, streams);
        return route;
    }

    public static ActivityRoute CreateUnprocessable(
        UserId userId, LoggedWorkoutId workoutId, string sport, DateTime startedAt, string sourceHash, DateTime now, string reason,
        int exerciseOrder = 0)
    {
        var route = new ActivityRoute(EntityId.New<ActivityRouteId>(), userId, workoutId, exerciseOrder);
        route.Describe(sport, startedAt);
        route.MarkUnprocessable(sourceHash, now, reason);
        return route;
    }

    /// <summary>Rebuilds the route from a (new) file; whatever failed before is forgotten.</summary>
    public void MarkProcessed(string sourceHash, DateTime now, RouteStats stats, string? polyline, RouteStreams streams)
    {
        Asserts.EnsureNotEmpty(sourceHash);
        if (string.IsNullOrEmpty(polyline) != (streams.Lat.Length == 0))
            throw new ArgumentException("A track with positions has a line, and one without has none.", nameof(polyline));
        Status = RouteStatus.Processed;
        FailureReason = null;
        SourceHash = sourceHash;
        Version = CurrentVersion;
        ProcessedAt = now;
        Stats = stats;
        Polyline = polyline;
        Streams = streams;
        HeartRateSource = null; // a new file brings its own heart rate (or none); a borrowed one is fetched again
        HeartRateLookedUpAt = null;
        ZoneTimes = null; // counted from the old streams
        BestEfforts = null;
        Weather = null; // the new track may start elsewhere or at another time
        WeatherLookedUpAt = null;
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
        HeartRateSource = null;
        HeartRateLookedUpAt = null;
        ZoneTimes = null;
        BestEfforts = null;
        Weather = null;
        WeatherLookedUpAt = null;
        ValidateState();
    }

    /// <summary>
    /// Gives a route whose own heart rate is missing or unusable (<see cref="HeartRateQuality.IsUsable"/>) one from another
    /// source (same length as the streams, null where there was no sample). Usable own heart rate is never replaced (its
    /// gaps can be filled with <see cref="FillHeartRateGaps"/>); reprocessing the file brings the original back. Summary
    /// heart rate follows, and the zone counting is dropped so it is redone.
    /// </summary>
    public void SubstituteHeartRate(int?[] hr, HeartRateSource source, DateTime now, double minCoverage = HeartRateQuality.MinCoverage)
    {
        var (streams, _) = RequireProcessed();
        if (HeartRateSource is null && HeartRateQuality.IsUsable(streams.Hr, minCoverage))
            throw new InvalidOperationException("The activity has usable heart rate of its own; it is never replaced.");
        if (hr.Length != streams.Count) throw new ArgumentException("One heart rate value per sample.", nameof(hr));
        if (!hr.Any(HeartRateQuality.IsReading)) throw new ArgumentException("No heart rate to store.", nameof(hr));

        SetHeartRate(streams with { Hr = hr, HrFilled = null });
        HeartRateSource = source;
        HeartRateLookedUpAt = now;
    }

    /// <summary>
    /// Fills the gaps in the file's own heart rate with <paramref name="borrowed"/> (same length as the streams), marking
    /// each filled point so <see cref="UnfillHeartRateGaps"/> can take them out again. Returns how many points were filled.
    /// </summary>
    public int FillHeartRateGaps(int?[] borrowed, DateTime now, double minCoverage = HeartRateQuality.MinCoverage)
    {
        var (streams, _) = RequireProcessed();
        if (HeartRateSource is not null || !HeartRateQuality.IsUsable(streams.Hr, minCoverage))
            throw new InvalidOperationException("Only usable heart rate of the activity's own has gaps to fill.");
        if (borrowed.Length != streams.Count) throw new ArgumentException("One heart rate value per sample.", nameof(borrowed));

        var hr = (int?[])streams.Hr!.Clone();
        var filled = streams.HrFilled is { } f ? (bool[])f.Clone() : new bool[hr.Length];
        var count = 0;
        for (var i = 0; i < hr.Length; i++)
        {
            if (HeartRateQuality.IsReading(hr[i]) || !HeartRateQuality.IsReading(borrowed[i])) continue;
            hr[i] = borrowed[i];
            filled[i] = true;
            count++;
        }
        HeartRateLookedUpAt = now;
        if (count == 0) return 0;
        SetHeartRate(streams with { Hr = hr, HrFilled = filled });
        return count;
    }

    /// <summary>Takes the filled points out again: the file's own heart rate, gaps and all.</summary>
    public void UnfillHeartRateGaps()
    {
        var (streams, _) = RequireProcessed();
        if (streams.HrFilled is not { } filled || streams.Hr is not { } hr) return;
        var own = hr.Select((h, i) => filled[i] ? null : h).ToArray();
        SetHeartRate(streams with { Hr = own, HrFilled = null });
    }

    /// <summary>The user's choice for this activity's gaps; null follows the setting. Filling or emptying is the caller's next step.</summary>
    public void ChooseHeartRateGapFill(bool? fill) => HeartRateGapFill = fill;

    private (RouteStreams Streams, RouteStats Stats) RequireProcessed() =>
        Status == RouteStatus.Processed && Streams is { } streams && Stats is { } stats
            ? (streams, stats)
            : throw new InvalidOperationException("Only a processed route has heart rate to change.");

    /// <summary>New heart rate: the summary follows and zones are recounted.</summary>
    private void SetHeartRate(RouteStreams streams)
    {
        var readings = streams.Hr?.Where(HeartRateQuality.IsReading).Select(h => h!.Value).ToList() ?? [];
        Streams = streams;
        Stats = Stats! with
        {
            AvgHr = readings.Count > 0 ? Math.Round(readings.Average(), 1) : null,
            MaxHr = readings.Count > 0 ? readings.Max() : null,
        };
        ZoneTimes = null;
    }

    /// <summary>Notes that a source was asked for heart rate and had none (yet), so it isn't asked again right away.</summary>
    public void MarkHeartRateLookedUp(DateTime now) => HeartRateLookedUpAt = now;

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

    /// <summary>Stores what was found when the weather was asked for; null (nothing yet) is asked again later.</summary>
    public void RecordWeather(RouteWeather? weather, DateTime now)
    {
        if (Status != RouteStatus.Processed) throw new InvalidOperationException("Only a processed route has weather.");
        Weather = weather ?? Weather;
        WeatherLookedUpAt = now;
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
        if (Status == RouteStatus.Processed && (Stats is null || Streams is null))
            throw new InvalidOperationException("A processed route has stats and streams.");
        if (Status == RouteStatus.Unprocessable && string.IsNullOrWhiteSpace(FailureReason))
            throw new InvalidOperationException("An unprocessable route says why.");
    }
}
