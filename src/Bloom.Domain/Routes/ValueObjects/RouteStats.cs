using Bloom.Domain.Shared;

namespace Bloom.Domain.Routes.ValueObjects;

/// <summary>
/// Summary numbers of a track, calculated once when the route is processed. Distance, elevation and elapsed time
/// follow the logbook's own GPX maths (haversine distance, climbs above the noise), so the two agree.
/// A number is null when the file carries no data for it (no clock, no elevation, no heart rate sensor).
/// </summary>
public record RouteStats : ValueObject
{
    public double DistanceM { get; init; }
    /// <summary>Last timestamp minus first.</summary>
    public double? ElapsedSeconds { get; init; }
    /// <summary>Time spent actually moving (stops and pauses removed).</summary>
    public double? MovingSeconds { get; init; }
    public double? ElevationGainM { get; init; }
    public double? ElevationLossM { get; init; }
    public double? AvgHr { get; init; }
    public int? MaxHr { get; init; }
    public double? AvgCadence { get; init; }
    public double? AvgPowerW { get; init; }
    /// <summary>When the track's first timestamp was (UTC); null when the file has no clock or was processed before this was kept. Lets other data (heart rate) be lined up with the track.</summary>
    public DateTime? StartedAtUtc { get; init; }

    private RouteStats() { }

    public static RouteStats Create(
        double distanceM,
        double? elapsedSeconds,
        double? movingSeconds,
        double? elevationGainM,
        double? elevationLossM,
        double? avgHr,
        int? maxHr,
        double? avgCadence,
        double? avgPowerW,
        DateTime? startedAtUtc = null)
    {
        if (!double.IsFinite(distanceM) || distanceM < 0)
            throw new ArgumentOutOfRangeException(nameof(distanceM), "A distance is zero or more.");
        if (elapsedSeconds is < 0 || movingSeconds is < 0 || elevationGainM is < 0 || elevationLossM is < 0)
            throw new ArgumentOutOfRangeException(nameof(elapsedSeconds), "Durations and climbs are zero or more.");

        return new RouteStats
        {
            DistanceM = distanceM,
            ElapsedSeconds = elapsedSeconds,
            MovingSeconds = movingSeconds,
            ElevationGainM = elevationGainM,
            ElevationLossM = elevationLossM,
            AvgHr = avgHr,
            MaxHr = maxHr,
            AvgCadence = avgCadence,
            AvgPowerW = avgPowerW,
            StartedAtUtc = startedAtUtc,
        };
    }
}
