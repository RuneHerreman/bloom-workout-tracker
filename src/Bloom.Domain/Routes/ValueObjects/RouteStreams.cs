using Bloom.Domain.Shared;

namespace Bloom.Domain.Routes.ValueObjects;

/// <summary>
/// The track resampled at even distance steps (even time steps when it has no distance), one array per channel, all <see cref="Count"/> long, so charts, the
/// map cursor and range selections line up by index. A channel the file doesn't have is null; a gap inside a
/// channel (a sensor dropout) is a null element. Units: metres, seconds since the start, degrees, metres/second.
/// </summary>
public record RouteStreams : ValueObject
{
    public int Count { get; init; }
    public double[] DistanceM { get; init; } = [];
    public double?[]? TimeS { get; init; }
    /// <summary>With <see cref="Lon"/>: empty for an activity without GPS.</summary>
    public double[] Lat { get; init; } = [];
    public double[] Lon { get; init; } = [];
    public double?[]? EleM { get; init; }
    public int?[]? Hr { get; init; }
    /// <summary>True where <see cref="Hr"/> was borrowed into a gap of the file's own heart rate; null when nothing was filled.</summary>
    public bool[]? HrFilled { get; init; }
    public int?[]? Cadence { get; init; }
    public int?[]? PowerW { get; init; }
    public double?[]? SpeedMps { get; init; }

    private RouteStreams() { }

    public static RouteStreams Create(
        double[] distanceM,
        double?[]? timeS,
        double[] lat,
        double[] lon,
        double?[]? eleM,
        int?[]? hr,
        int?[]? cadence,
        int?[]? powerW,
        double?[]? speedMps)
    {
        var count = distanceM.Length;
        if (count < 2)
            throw new ArgumentException("Streams need at least two samples.", nameof(distanceM));
        if ((lat.Length != count && lat.Length != 0) || lon.Length != lat.Length
            || (timeS is not null && timeS.Length != count)
            || (eleM is not null && eleM.Length != count)
            || (hr is not null && hr.Length != count)
            || (cadence is not null && cadence.Length != count)
            || (powerW is not null && powerW.Length != count)
            || (speedMps is not null && speedMps.Length != count))
            throw new ArgumentException("Every channel has one value per sample.");

        return new RouteStreams
        {
            Count = count,
            DistanceM = distanceM,
            TimeS = timeS,
            Lat = lat,
            Lon = lon,
            EleM = eleM,
            Hr = hr,
            Cadence = cadence,
            PowerW = powerW,
            SpeedMps = speedMps,
        };
    }
}
