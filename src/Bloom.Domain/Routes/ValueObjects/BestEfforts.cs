using Bloom.Domain.Shared;

namespace Bloom.Domain.Routes.ValueObjects;

/// <summary>
/// The fastest stretches found inside one activity: per distance (400 m ... marathon) for runs, per duration
/// (5/20/60 min, power or speed) for rides. <see cref="Version"/> is the algorithm that found them and
/// <see cref="Basis"/> the kind of sport they were found for, so a newer algorithm or a changed sport is recalculated.
/// An activity with nothing to report (too short, no clock, another sport) keeps an empty list: it is "done", not "pending".
/// </summary>
public record BestEfforts : ValueObject
{
    public int Version { get; init; }
    public string Basis { get; init; } = string.Empty;
    public List<BestEffort> Efforts { get; init; } = [];

    private BestEfforts() { }

    public static BestEfforts Create(int version, string basis, IReadOnlyList<BestEffort> efforts)
    {
        if (version < 1) throw new ArgumentOutOfRangeException(nameof(version), "A version is one or more.");
        Asserts.EnsureNotEmpty(basis);
        if (efforts.Select(e => e.Key).Distinct().Count() != efforts.Count)
            throw new ArgumentException("An activity has one best effort per key.", nameof(efforts));
        return new BestEfforts { Version = version, Basis = basis, Efforts = [.. efforts] };
    }
}

/// <summary>
/// One best effort with where it sits in the activity: <see cref="StartDistanceM"/> / <see cref="StartTimeS"/> are exact
/// offsets from the start, <see cref="StartIndex"/> / <see cref="EndIndex"/> the stream samples that enclose it (for highlighting on charts).
/// <see cref="AvgPowerW"/> is only set for power efforts.
/// </summary>
public record BestEffort : ValueObject
{
    public string Key { get; init; } = string.Empty;
    public int StartIndex { get; init; }
    public int EndIndex { get; init; }
    public double StartDistanceM { get; init; }
    public double StartTimeS { get; init; }
    public double DistanceM { get; init; }
    public double DurationS { get; init; }
    public double AvgSpeedMps { get; init; }
    public int? AvgPowerW { get; init; }

    private BestEffort() { }

    public static BestEffort Create(
        string key, int startIndex, int endIndex, double startDistanceM, double startTimeS,
        double distanceM, double durationS, double avgSpeedMps, int? avgPowerW)
    {
        Asserts.EnsureNotEmpty(key);
        if (startIndex < 0 || endIndex < startIndex) throw new ArgumentException("An effort spans samples from a start to a later end.");
        if (!double.IsFinite(startDistanceM) || startDistanceM < 0 || !double.IsFinite(startTimeS) || startTimeS < 0)
            throw new ArgumentOutOfRangeException(nameof(startDistanceM), "Offsets are zero or more.");
        if (!double.IsFinite(distanceM) || distanceM < 0 || !double.IsFinite(durationS) || durationS <= 0 || !double.IsFinite(avgSpeedMps) || avgSpeedMps < 0)
            throw new ArgumentOutOfRangeException(nameof(durationS), "An effort has a distance and a positive duration.");
        if (avgPowerW is < 0) throw new ArgumentOutOfRangeException(nameof(avgPowerW), "Power is zero or more.");

        return new BestEffort
        {
            Key = key,
            StartIndex = startIndex,
            EndIndex = endIndex,
            StartDistanceM = startDistanceM,
            StartTimeS = startTimeS,
            DistanceM = distanceM,
            DurationS = durationS,
            AvgSpeedMps = avgSpeedMps,
            AvgPowerW = avgPowerW,
        };
    }
}
