using Bloom.Domain.Routes;

namespace Bloom.Application.Routes;

/// <summary>
/// Turns a FIT file into track points: time, position, distance, heart rate, cadence, power and speed, as far as the device recorded them.
/// <list type="bullet">
/// <item>Only a workout of one sport: a course, a settings file or a triathlon is refused with a reason.</item>
/// <item>Without GPS (pool, indoor trainer) the points have no position and the distance is the device's own. In a pool it is counted from the
/// lengths, spread over each, or a swimmer would stand still between two walls.</item>
/// <item>With GPS every point has a position: the ones before the first fix or in a tunnel get one from their neighbours.</item>
/// <item>A value nobody has (heart rate 255, 60 kW) is dropped; the rest of its point stays.</item>
/// </list>
/// </summary>
public static class FitTrack
{
    /// <summary>The device's clock counts seconds from here.</summary>
    public static readonly DateTime Epoch = new(1989, 12, 31, 0, 0, 0, DateTimeKind.Utc);
    /// <summary>Unpacked. A day-long ride at a sample a second is about 5 MB.</summary>
    public const int MaxBytes = 32 * 1024 * 1024;
    /// <summary>More than two days at a sample a second: a tiny message can repeat millions of times in a hostile file.</summary>
    public const int MaxPoints = 200_000;

    /// <summary>Below this the clock was never set and counts from when the device was switched on.</summary>
    private const uint FirstRealTime = 0x10000000;
    private const int ActivityFile = 4;
    private const int Transition = 3;
    private const int ActiveLength = 1;
    private const double MaxSpeedMps = 60;

    // The messages Bloom reads.
    private const ushort FileId = 0, Session = 18, Record = 20, PoolLength = 101;

    public static IReadOnlyList<TrackPoint> Parse(byte[] file)
    {
        if (file.Length > MaxBytes) throw TooLarge();

        var isActivity = false;
        var sports = new HashSet<double>();
        double? poolM = null;
        var points = new List<TrackPoint>();
        var lengths = new List<(DateTime Start, DateTime End)>();
        foreach (var m in FitReader.Messages(file))
        {
            switch (m.Kind)
            {
                case FileId:
                    isActivity |= m.Number(0) == ActivityFile;
                    break;
                case Session:
                    if (m.Number(5) is { } sport && sport != Transition) sports.Add(sport);
                    poolM ??= m.Number(44) / 100;
                    break;
                case PoolLength when m.Number(12) is null or ActiveLength && Moment(m.Number(2)) is { } start && m.Number(3) is > 0 and var ms:
                    if (lengths.Count >= MaxPoints) throw TooLarge();
                    lengths.Add((start, start.AddMilliseconds(ms)));
                    break;
                case Record when Moment(m.Clock) is { } at:
                    if (points.Count >= MaxPoints) throw TooLarge();
                    points.Add(Point(m, at));
                    break;
            }
        }

        if (!isActivity) throw new InvalidTrackException("The file isn't a workout.");
        if (sports.Count > 1) throw new InvalidTrackException("The file holds more than one sport.");

        if (poolM is > 0 && lengths.Count > 0) points = Swum(points, lengths, poolM.Value);
        points = OnePerMoment(points);
        if (points.Count < 2) throw new InvalidTrackException("The file has no recorded data.");
        return Positioned(Measured(points));
    }

    private static InvalidTrackException TooLarge() => new("The file is too large.");

    private static DateTime? Moment(double? seconds) => seconds is >= FirstRealTime ? Epoch.AddSeconds(seconds.Value) : null;

    private static TrackPoint Point(FitMessage m, DateTime at)
    {
        // Positions are fractions of half a turn.
        var lat = m.Number(0) * 180 / 2147483648.0;
        var lon = m.Number(1) * 180 / 2147483648.0;
        var placed = lat is >= -90 and <= 90 && lon is >= -180 and <= 180;
        return new TrackPoint(
            placed ? lat : null, placed ? lon : null,
            Within((m.Number(78) ?? m.Number(2)) / 5 - 500, -500, 9000),
            at,
            Within(m.Number(3), HeartRateQuality.MinBpm, HeartRateQuality.MaxBpm),
            m.Number(4) + (m.Number(53) ?? 0) / 128,
            Within(m.Number(7), 0, BestEffortCalculator.MaxPowerW),
            Within((m.Number(73) ?? m.Number(6)) / 1000, 0, MaxSpeedMps),
            m.Number(5) / 100);
    }

    private static double? Within(double? value, double min, double max) => value >= min && value <= max ? value : null;

    /// <summary>In order of time. Some devices write what each sensor said in a message of its own: those make one point.</summary>
    private static List<TrackPoint> OnePerMoment(List<TrackPoint> points)
    {
        var merged = new List<TrackPoint>(points.Count);
        foreach (var point in points.OrderBy(p => p.Time))
        {
            if (merged.Count > 0 && merged[^1].Time == point.Time) merged[^1] = Merge(merged[^1], point);
            else merged.Add(point);
        }
        return merged;
    }

    private static TrackPoint Merge(TrackPoint a, TrackPoint b) => new(
        a.Lat ?? b.Lat, a.Lat is null ? b.Lon : a.Lon, a.EleM ?? b.EleM, a.Time, a.Hr ?? b.Hr, a.Cadence ?? b.Cadence, a.PowerW ?? b.PowerW,
        a.SpeedMps ?? b.SpeedMps, a.DistanceM ?? b.DistanceM);

    /// <summary>The distance at every point from the lengths swum. A watch that kept no points gets one at each wall.</summary>
    private static List<TrackPoint> Swum(List<TrackPoint> points, List<(DateTime Start, DateTime End)> lengths, double poolM)
    {
        lengths.Sort((a, b) => a.Start.CompareTo(b.Start));
        if (points.Count < 2)
            points = [.. lengths.SelectMany(l => new[] { l.Start, l.End }).Distinct().Order().Select(at => new TrackPoint(null, null, null, at, null, null, null, null))];
        points.Sort((a, b) => a.Time!.Value.CompareTo(b.Time!.Value));

        var done = 0;
        for (var i = 0; i < points.Count; i++)
        {
            var at = points[i].Time!.Value;
            while (done < lengths.Count && lengths[done].End <= at) done++;
            // The last lengths can end after the last point: they count in full.
            var metres = i == points.Count - 1 ? lengths.Count * poolM
                : (done + (done < lengths.Count && at > lengths[done].Start ? (at - lengths[done].Start) / (lengths[done].End - lengths[done].Start) : 0)) * poolM;
            points[i] = points[i] with { DistanceM = metres, SpeedMps = null };
        }
        return points;
    }

    /// <summary>The device's distance at every point, never going back; none anywhere when it measured none.</summary>
    private static List<TrackPoint> Measured(List<TrackPoint> points)
    {
        var known = Filled(points, p => p.DistanceM);
        if (known is null) return [.. points.Select(p => p with { DistanceM = null })];
        double furthest = known[0], first = known[0];
        return [.. points.Select((p, i) => p with { DistanceM = (furthest = Math.Max(furthest, known[i])) - first })];
    }

    private static List<TrackPoint> Positioned(List<TrackPoint> points)
    {
        if (Filled(points, p => p.Lat) is { } lat && Filled(points, p => p.Lon) is { } lon)
            return [.. points.Select((p, i) => p with { Lat = lat[i], Lon = lon[i] })];
        // Indoors the height is only the weather changing the air pressure.
        return [.. points.Select(p => p with { Lat = null, Lon = null, EleM = null })];
    }

    /// <summary>A value for every point: in a gap in proportion to the time, before the first and after the last the nearest. Null when fewer than two have one.</summary>
    private static double[]? Filled(List<TrackPoint> points, Func<TrackPoint, double?> of)
    {
        var known = Enumerable.Range(0, points.Count).Where(i => of(points[i]) is not null).ToArray();
        if (known.Length < 2) return null;
        var all = new double[points.Count];
        for (int i = 0, next = 0; i < all.Length; i++)
        {
            while (next < known.Length && known[next] < i) next++;
            if (next == 0) all[i] = of(points[known[0]])!.Value;
            else if (next == known.Length) all[i] = of(points[known[^1]])!.Value;
            else
            {
                int a = known[next - 1], b = known[next];
                double from = of(points[a])!.Value, to = of(points[b])!.Value;
                all[i] = from + (to - from) * ((points[i].Time!.Value - points[a].Time!.Value) / (points[b].Time!.Value - points[a].Time!.Value));
            }
        }
        return all;
    }
}
