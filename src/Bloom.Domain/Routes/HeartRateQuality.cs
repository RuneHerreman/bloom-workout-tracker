namespace Bloom.Domain.Routes;

/// <summary>
/// Whether a track's own heart rate can be trusted. A reading outside <see cref="MinBpm"/>–<see cref="MaxBpm"/> (a strap
/// that reports 0 or 255) counts as missing. Unusable heart rate is replaced by what the watch recorded at the same time;
/// usable heart rate with gaps can have only its gaps filled.
/// </summary>
public static class HeartRateQuality
{
    public const int MinBpm = 30;
    public const int MaxBpm = 230;
    /// <summary>Less than this share of the track with a real reading: the strap was mostly off.</summary>
    public const double MinCoverage = 0.5;
    /// <summary>Readings that never move more than this over a whole activity are a stuck sensor.</summary>
    public const int MinSpreadBpm = 5;

    public static bool IsReading(int? bpm) => bpm is >= MinBpm and <= MaxBpm;

    /// <summary>Missing, mostly gaps, or flat: false.</summary>
    public static bool IsUsable(int?[]? hr, double minCoverage = MinCoverage)
    {
        if (hr is not { Length: > 0 }) return false;
        var readings = hr.Where(IsReading).Select(h => h!.Value).ToList();
        if (readings.Count == 0 || readings.Count < hr.Length * minCoverage) return false;
        return readings.Max() - readings.Min() >= MinSpreadBpm;
    }

    public static bool HasGaps(int?[]? hr) => hr is not null && hr.Any(h => !IsReading(h));
}
