using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Routes;

/// <summary>One processed route as a heatmap needs it: when, what and the simplified track, without the heavy streams.</summary>
public sealed record RoutePolyline(Guid WorkoutId, int ExerciseOrder, DateTime StartedAt, string Sport, double DistanceM, string Polyline);

/// <summary>The best efforts of one processed route, without its streams.</summary>
public sealed record RouteBestEfforts(Guid WorkoutId, int ExerciseOrder, DateTime StartedAt, string Sport, IReadOnlyList<BestEffort> Efforts);

/// <summary>How far, how long and how hard one processed route was, without its streams.</summary>
/// <param name="EffortBasis">The kind of sport its best efforts were looked for in (Running, Cycling, None); null when they weren't yet.</param>
public sealed record RouteEffort(Guid WorkoutId, DateTime StartedAt, string Sport, double DistanceM, double? MovingSeconds, double? ElapsedSeconds, double? AvgHr, ZoneTimes? ZoneTimes, RouteWeather? Weather = null, double? ElevationGainM = null, string? EffortBasis = null);

/// <summary>When a processed route was recorded, by its own clock, and from which file.</summary>
public sealed record RecordedRoute(Guid WorkoutId, DateTime? StartedAtUtc, double? ElapsedSeconds, string SourceHash);

/// <summary>Reads that feed a figure or a list name the <see cref="WorkoutKinds"/> of log they want; upkeep of the routes themselves covers every kind.</summary>
public interface IActivityRouteRepository : IRepository<ActivityRoute, ActivityRouteId>
{
    /// <summary>The route of one exercise of the workout; without <paramref name="exerciseOrder"/>, its first route.</summary>
    Task<Optional<ActivityRoute>> ByWorkout(LoggedWorkoutId workoutId, int? exerciseOrder = null, CancellationToken ct = default);

    /// <summary>Every route of the workout, one per exercise with a file.</summary>
    Task<IReadOnlyList<ActivityRoute>> AllOfWorkout(LoggedWorkoutId workoutId, CancellationToken ct = default);

    /// <summary>The user's processed routes with GPS started in [from, to), oldest first; <paramref name="sport"/> (case-insensitive) narrows them to one exercise.</summary>
    Task<IReadOnlyList<RoutePolyline>> Polylines(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, string? sport, CancellationToken ct = default);

    /// <summary>The user's processed routes built from the file with this hash, or whose own clock started in [from, to).</summary>
    Task<IReadOnlyList<RecordedRoute>> RecordedFrom(UserId userId, WorkoutKinds kinds, string sourceHash, DateTime from, DateTime to, CancellationToken ct = default);

    /// <summary>
    /// Ids of the user's workouts with an exercise that carries a GPX/TCX file but has no route built by <paramref name="version"/> or newer.
    /// Oldest first, at most <paramref name="take"/>. Workouts whose file failed are not listed again (their failure is a route too).
    /// </summary>
    Task<IReadOnlyList<LoggedWorkoutId>> WorkoutsNeedingRoute(UserId userId, int version, int take, CancellationToken ct = default);

    /// <summary>
    /// The user's processed routes whose time in zone isn't counted with <paramref name="fingerprint"/> (null = the user has no zones,
    /// so any stored counting is stale). At most <paramref name="take"/>, oldest first; a counted route is never listed again.
    /// </summary>
    Task<IReadOnlyList<ActivityRoute>> NeedingZoneTimes(UserId userId, string? fingerprint, int take, CancellationToken ct = default);

    /// <summary>
    /// The user's processed routes whose best efforts were not found by <paramref name="version"/> or newer (never calculated, or by an
    /// older algorithm). At most <paramref name="take"/>, oldest first; a calculated route (even one with no efforts) is never listed again.
    /// </summary>
    Task<IReadOnlyList<ActivityRoute>> NeedingBestEfforts(UserId userId, int version, int take, CancellationToken ct = default);

    /// <summary>
    /// The user's processed routes with a clock but no heart rate of their own or borrowed, that started at or after <paramref name="since"/>
    /// and haven't been looked up since <paramref name="retryBefore"/> (never looked up counts). At most <paramref name="take"/>, newest first.
    /// </summary>
    Task<IReadOnlyList<ActivityRoute>> NeedingHeartRate(UserId userId, DateTime retryBefore, int take, CancellationToken ct = default);

    /// <summary>
    /// The user's processed outdoor routes with GPS, a clock and no weather yet, that started before <paramref name="startedBefore"/> and
    /// weren't asked about since <paramref name="retryBefore"/>. At most <paramref name="take"/>: never asked first (newest first).
    /// </summary>
    Task<IReadOnlyList<ActivityRoute>> NeedingWeather(UserId userId, DateTime startedBefore, DateTime retryBefore, int take, CancellationToken ct = default);

    /// <summary>The best efforts of every processed route of the user that has any, oldest first, without loading the streams.</summary>
    Task<IReadOnlyList<RouteBestEfforts>> BestEffortsOf(UserId userId, WorkoutKinds kinds, CancellationToken ct = default);

    /// <summary>Each processed route's highest heart rate and its day, for automatic zones (routes without heart rate left out).</summary>
    Task<IReadOnlyList<HeartRatePeak>> HeartRatePeaks(UserId userId, WorkoutKinds kinds, CancellationToken ct = default);

    /// <summary>The user's processed routes of the exercise with this name, streams and all: for when the exercise itself changes.</summary>
    Task<IReadOnlyList<ActivityRoute>> OfSport(UserId userId, string sport, CancellationToken ct = default);

    /// <summary>The time and heart rate of every processed route of the user, without loading the streams.</summary>
    Task<IReadOnlyList<RouteEffort>> EffortsOf(UserId userId, WorkoutKinds kinds, CancellationToken ct = default);
}
