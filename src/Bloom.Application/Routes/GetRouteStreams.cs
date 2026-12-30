using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="WorkoutId">A route is addressed by the id of the workout it belongs to.</param>
/// <param name="Exercise">Which exercise's route (its order in the workout); null: the first.</param>
public sealed record GetRouteStreamsInput(Guid WorkoutId, int? Exercise = null);

/// <summary>
/// The resampled streams of one route, every channel <see cref="Count"/> long: <c>distanceM</c> always, the rest only when the file
/// had them (null otherwise; gaps inside a channel are null elements). An activity without GPS has empty <c>lat</c>/<c>lon</c> and no polyline.
/// Pass the same index into every array to sync charts and the map; <c>timeS</c> is seconds since the start.
/// <c>zones</c> are the user's heart-rate zones (automatic unless they set their own) and <c>zoneSeconds</c> the moving time spent in each
/// of the five (null when the activity has no heart rate or clock), adding up to the moving time.
/// <c>hrSource</c> says where <c>hr</c> came from when it is borrowed (e.g. "GoogleHealth"); null when it is the activity's own.
/// <c>hrFilled</c> marks the points of the activity's own heart rate that were filled in from the watch (null: none);
/// <c>hrHasGaps</c> says its own heart rate has (or had, before filling) gaps, so filling can be switched for it, and
/// <c>hrGapFill</c> is that switch (null: follows the setting).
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
    string? Polyline,
    HeartRateZonesData? Zones,
    double[]? ZoneSeconds,
    HeartRateSource? HrSource = null,
    bool[]? HrFilled = null,
    bool HrHasGaps = false,
    bool? HrGapFill = null,
    RouteWeatherData? Weather = null);

/// <summary>The weather at the start (#94). <c>windFromDeg</c> is where the wind comes from, from north.</summary>
public sealed record RouteWeatherData(
    double TemperatureC,
    double ApparentTemperatureC,
    double HumidityPct,
    double WindSpeedMps,
    double WindFromDeg,
    double PrecipitationMm);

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

/// <summary>
/// The streams of one of the user's routes. A workout whose route the backfill hasn't reached yet (or that an older
/// version built) is processed on the spot, so opening an activity never waits for the job. No file or module off is
/// "not found"; a file that can't be read is "unprocessable", with the reason.
/// </summary>
public class GetRouteStreams(IUnitOfWork uow, ICurrentUser currentUser, WorkoutRouteSync sync, TimeProvider time)
    : IUseCase<GetRouteStreamsInput, GetRouteStreamsOutput>
{
    public async Task<GetRouteStreamsOutput> Execute(GetRouteStreamsInput input, CancellationToken ct = default)
    {
        var workoutId = EntityId.New<LoggedWorkoutId>(input.WorkoutId);
        var routes = uow.Repo<IActivityRouteRepository>();
        var found = await routes.ByWorkout(workoutId, input.Exercise, ct);

        if (!found.HasValue || found.Value.Version < ActivityRoute.CurrentVersion)
        {
            var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(workoutId);
            if (workout.HasValue && workout.Value.UserId == currentUser.UserId)
            {
                await sync.Sync(uow, workout.Value, ct);
                await uow.Do(ct);
                found = await routes.ByWorkout(workoutId, input.Exercise, ct);
            }
        }

        if (!found.HasValue || found.Value.UserId != currentUser.UserId)
            throw new RouteNotFoundException($"No processed route for workout {input.WorkoutId}");
        if (found.Value is { Status: RouteStatus.Unprocessable } failed)
            throw new RouteUnprocessableException(failed.FailureReason ?? "The route file couldn't be read.");
        if (found.Value is not { Status: RouteStatus.Processed, Stats: { } stats, Streams: { } s } route)
            throw new RouteNotFoundException($"No processed route for workout {input.WorkoutId}");

        // The stored counting if it was made with the current zones; right after an edit the background recount may not
        // have reached this route yet, so it is counted on the spot (cheap, and never saved from a read).
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var zones = user.HasValue ? await AutomaticZones.InUse(uow, user.Value, today, ct) : null;
        double[]? zoneSeconds = null;
        if (zones is not null)
        {
            var counted = route.ZoneTimes is { } stored && stored.Fingerprint == zones.Fingerprint
                ? stored
                : ZoneTimeCalculator.Calculate(s, stats, zones);
            zoneSeconds = counted.IsEmpty ? null : counted.Seconds;
        }

        var minCoverage = await RecordedTrack.IsFromRecordingApp(uow, workoutId) ? 0 : HeartRateQuality.MinCoverage;
        return new GetRouteStreamsOutput(
            input.WorkoutId, route.Sport, route.StartedAt,
            new RouteStatsData(stats.DistanceM, stats.ElapsedSeconds, stats.MovingSeconds, stats.ElevationGainM, stats.ElevationLossM,
                stats.AvgHr, stats.MaxHr, stats.AvgCadence, stats.AvgPowerW),
            s.Count, s.DistanceM, s.TimeS, s.Lat, s.Lon, s.EleM, s.Hr, s.Cadence, s.PowerW, s.SpeedMps, route.Polyline, HeartRateZonesData.From(zones), zoneSeconds, route.HeartRateSource,
            s.HrFilled, route.HeartRateSource is null && HeartRateQuality.IsUsable(s.Hr, minCoverage) && (s.HrFilled is not null || HeartRateQuality.HasGaps(s.Hr)),
            route.HeartRateGapFill,
            user.HasValue && user.Value.Preferences.CardioModule && route.Weather is { } w
                ? new RouteWeatherData(w.TemperatureC, w.ApparentTemperatureC, w.HumidityPct, w.WindSpeedMps, w.WindDirectionDeg, w.PrecipitationMm)
                : null);
    }
}
