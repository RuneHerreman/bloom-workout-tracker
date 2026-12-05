using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="WorkoutId">A route is addressed by the id of the workout it belongs to.</param>
public sealed record GetRouteStreamsInput(Guid WorkoutId);

/// <summary>
/// The resampled streams of one route, every channel <see cref="Count"/> long: <c>distanceM</c> and <c>lat</c>/<c>lon</c>
/// always, the rest only when the file had them (null otherwise; gaps inside a channel are null elements).
/// Pass the same index into every array to sync charts and the map; <c>timeS</c> is seconds since the start.
/// </summary>
public sealed record GetRouteStreamsOutput(
    Guid WorkoutId,
    string Sport,
    DateTime StartedAt,
    RouteStatsData Stats,
    int Count,
    double[] DistanceM,
    double?[]? TimeS,
    double[] Lat,
    double[] Lon,
    double?[]? EleM,
    int?[]? Hr,
    int?[]? Cadence,
    int?[]? PowerW,
    double?[]? SpeedMps,
    string Polyline);

public sealed record RouteStatsData(
    double DistanceM,
    double? ElapsedSeconds,
    double? MovingSeconds,
    double? ElevationGainM,
    double? ElevationLossM,
    double? AvgHr,
    int? MaxHr,
    double? AvgCadence,
    double? AvgPowerW);

/// <summary>The streams of one of the user's routes. A workout without a processed route (no file, unreadable file, module off) is "not found".</summary>
public class GetRouteStreams(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRouteStreamsInput, GetRouteStreamsOutput>
{
    public async Task<GetRouteStreamsOutput> Execute(GetRouteStreamsInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IActivityRouteRepository>().ByWorkout(EntityId.New<LoggedWorkoutId>(input.WorkoutId), ct);
        if (!found.HasValue || found.Value.UserId != currentUser.UserId
            || found.Value is not { Status: RouteStatus.Processed, Stats: { } stats, Streams: { } s, Polyline: { } polyline } route)
            throw new RouteNotFoundException($"No processed route for workout {input.WorkoutId}");

        return new GetRouteStreamsOutput(
            input.WorkoutId, route.Sport, route.StartedAt,
            new RouteStatsData(stats.DistanceM, stats.ElapsedSeconds, stats.MovingSeconds, stats.ElevationGainM, stats.ElevationLossM,
                stats.AvgHr, stats.MaxHr, stats.AvgCadence, stats.AvgPowerW),
            s.Count, s.DistanceM, s.TimeS, s.Lat, s.Lon, s.EleM, s.Hr, s.Cadence, s.PowerW, s.SpeedMps, polyline);
    }
}
