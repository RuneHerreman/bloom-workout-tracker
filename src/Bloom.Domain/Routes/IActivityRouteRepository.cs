using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Routes;

/// <summary>One processed route as a heatmap needs it: when, what and the simplified track, without the heavy streams.</summary>
public sealed record RoutePolyline(Guid WorkoutId, DateTime StartedAt, string Sport, double DistanceM, string Polyline);

public interface IActivityRouteRepository : IRepository<ActivityRoute, ActivityRouteId>
{
    Task<Optional<ActivityRoute>> ByWorkout(LoggedWorkoutId workoutId, CancellationToken ct = default);

    /// <summary>The user's processed routes started in [from, to), oldest first; <paramref name="sport"/> (case-insensitive) narrows them to one exercise.</summary>
    Task<IReadOnlyList<RoutePolyline>> Polylines(UserId userId, DateTime from, DateTime to, string? sport, CancellationToken ct = default);

    /// <summary>
    /// Ids of the user's workouts that carry a GPX/TCX file but have no route built by <paramref name="version"/> or newer.
    /// Oldest first, at most <paramref name="take"/>. Workouts whose file failed are not listed again (their failure is a route too).
    /// </summary>
    Task<IReadOnlyList<LoggedWorkoutId>> WorkoutsNeedingRoute(UserId userId, int version, int take, CancellationToken ct = default);
}
