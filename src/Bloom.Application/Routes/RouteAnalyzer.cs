using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

/// <summary>
/// Turns a parsed track into summary stats, resampled streams and a simplified polyline. Pure maths, no I/O.
/// <para>
/// The distance (haversine, R = 6371 km), elevation gain (raw sum of climbs) and elapsed time (last minus first
/// timestamp) are deliberately the same calculation as the frontend's <c>parseGpx</c>, so a workout shows the same
/// numbers whichever side calculated them. Moving time is new: segments slower than <see cref="MovingSpeedMps"/> count as stopped.
/// </para>
/// </summary>
public static class RouteAnalyzer
{
    private const double EarthRadiusM = 6371000;

    /// <summary>Slower than this (about 1.8 km/h) is standing still, not moving.</summary>
    public const double MovingSpeedMps = 0.5;
    /// <summary>The streams hold at most this many samples, however long the activity.</summary>
    public const int MaxSamples = 1000;
    /// <summary>Samples are never closer than this (metres) unless the track is shorter than that.</summary>
    public const double MinStepM = 5;
    public const double PolylineToleranceM = 5;
    /// <summary>A heatmap polyline is capped here: about 1 KB encoded, so a year of runs stays far below 1 MB.</summary>
    public const int MaxPolylinePoints = 200;
    /// <summary>The logbook smooths speed over ±5 points; the streams do the same.</summary>
    private const int SpeedSmoothingWindow = 5;

    public static RouteAnalysis Analyze(IReadOnlyList<TrackPoint> points)
    {
        if (points.Count < 2) throw new InvalidTrackException("The file has fewer than two track points.");

        var cumulative = new double[points.Count];
        for (var i = 1; i < points.Count; i++)
            cumulative[i] = cumulative[i - 1] + Haversine(points[i - 1], points[i]);

        var stats = Summarize(points, cumulative);
        var streams = Resample(points, cumulative);

        var simplified = PolylineSimplifier.Simplify([.. points.Select(p => (p.Lat, p.Lon))], PolylineToleranceM, MaxPolylinePoints);
        return new RouteAnalysis(stats, PolylineSimplifier.Encode(simplified), streams);
    }

    // ── Stats ────────────────────────────────────────────────────────────────

    private static RouteStats Summarize(IReadOnlyList<TrackPoint> points, double[] cumulative)
    {
        double? gain = null, loss = null;
        double? prevEle = null;
        foreach (var p in points)
        {
            if (p.EleM is not { } ele) continue;
            if (prevEle is { } prev)
            {
                gain = (gain ?? 0) + Math.Max(0, ele - prev);
                loss = (loss ?? 0) + Math.Max(0, prev - ele);
            }
            prevEle = ele;
        }
        if (prevEle is not null) { gain ??= 0; loss ??= 0; }

        var firstTime = points.FirstOrDefault(p => p.Time is not null)?.Time;
        var lastTime = points.LastOrDefault(p => p.Time is not null)?.Time;
        double? elapsed = firstTime is { } f && lastTime is { } l ? Math.Max(0, (l - f).TotalSeconds) : null;

        double? moving = null;
        if (elapsed is not null)
        {
            var total = 0.0;
            for (var i = 1; i < points.Count; i++)
            {
                if (points[i - 1].Time is not { } t0 || points[i].Time is not { } t1) continue;
                var dt = (t1 - t0).TotalSeconds;
                if (dt <= 0) continue;
                if ((cumulative[i] - cumulative[i - 1]) / dt >= MovingSpeedMps) total += dt;
            }
            moving = total;
        }

        var hr = points.Where(p => p.Hr is > 0).Select(p => p.Hr!.Value).ToList();
        var cadence = points.Where(p => p.Cadence is not null).Select(p => p.Cadence!.Value).ToList();
        var power = points.Where(p => p.PowerW is not null).Select(p => p.PowerW!.Value).ToList();

        return RouteStats.Create(
            cumulative[^1],
            elapsed,
            moving,
            gain,
            loss,
            hr.Count > 0 ? Math.Round(hr.Average(), 1) : null,
            hr.Count > 0 ? (int)Math.Round(hr.Max()) : null,
            cadence.Count > 0 ? Math.Round(cadence.Average(), 1) : null,
            power.Count > 0 ? Math.Round(power.Average(), 1) : null,
            firstTime is { } start ? DateTime.SpecifyKind(start, DateTimeKind.Utc) : null);
    }

    // ── Streams ──────────────────────────────────────────────────────────────

    private static RouteStreams Resample(IReadOnlyList<TrackPoint> points, double[] cumulative)
    {
        var total = cumulative[^1];
        var n = points.Count;

        var firstTime = points.FirstOrDefault(p => p.Time is not null)?.Time;
        var time = firstTime is null ? null : points.Select(p => p.Time is { } t ? (t - firstTime.Value).TotalSeconds : (double?)null).ToArray();
        var ele = points.Any(p => p.EleM is not null) ? points.Select(p => p.EleM).ToArray() : null;
        var hr = points.Any(p => p.Hr is > 0) ? points.Select(p => p.Hr is > 0 ? p.Hr : null).ToArray() : null;
        var cad = points.Any(p => p.Cadence is not null) ? points.Select(p => p.Cadence).ToArray() : null;
        var power = points.Any(p => p.PowerW is not null) ? points.Select(p => p.PowerW).ToArray() : null;
        var speed = Speeds(points, cumulative, time);

        // A track that never moved can't be sampled by distance; keep its two ends so the shape is still valid.
        var samples = total <= 0 ? 2 : Math.Clamp((int)Math.Ceiling(total / MinStepM) + 1, 2, MaxSamples);

        var dist = new double[samples];
        var lat = new double[samples];
        var lon = new double[samples];
        var oTime = time is null ? null : new double?[samples];
        var oEle = ele is null ? null : new double?[samples];
        var oHr = hr is null ? null : new int?[samples];
        var oCad = cad is null ? null : new int?[samples];
        var oPower = power is null ? null : new int?[samples];
        var oSpeed = speed is null ? null : new double?[samples];

        var seg = 0;
        for (var k = 0; k < samples; k++)
        {
            var target = total <= 0 ? 0 : total * k / (samples - 1);
            int a, b;
            double f;
            if (total <= 0) { a = k == 0 ? 0 : n - 1; b = a; f = 0; }
            else
            {
                while (seg < n - 2 && cumulative[seg + 1] < target) seg++;
                a = seg;
                b = seg + 1;
                var span = cumulative[b] - cumulative[a];
                f = span <= 0 ? 0 : Math.Clamp((target - cumulative[a]) / span, 0, 1);
            }

            dist[k] = Math.Round(target, 1);
            lat[k] = Math.Round(Lerp(points[a].Lat, points[b].Lat, f), 6);
            lon[k] = Math.Round(Lerp(points[a].Lon, points[b].Lon, f), 6);
            if (oTime is not null) oTime[k] = Round(Blend(time![a], time[b], f), 1);
            if (oEle is not null) oEle[k] = Round(Blend(ele![a], ele[b], f), 1);
            if (oHr is not null) oHr[k] = RoundInt(Blend(hr![a], hr[b], f));
            if (oCad is not null) oCad[k] = RoundInt(Blend(cad![a], cad[b], f));
            if (oPower is not null) oPower[k] = RoundInt(Blend(power![a], power[b], f));
            if (oSpeed is not null) oSpeed[k] = Round(Blend(speed![a], speed[b], f), 2);
        }

        return RouteStreams.Create(dist, oTime, lat, lon, oEle, oHr, oCad, oPower, oSpeed);
    }

    /// <summary>The device's own speed where it recorded one, else distance over time; smoothed like the logbook does.</summary>
    private static double?[]? Speeds(IReadOnlyList<TrackPoint> points, double[] cumulative, double?[]? time)
    {
        var n = points.Count;
        var raw = new double?[n];
        var any = false;
        for (var i = 0; i < n; i++)
        {
            if (points[i].SpeedMps is { } reported && reported >= 0) raw[i] = reported;
            else if (i > 0 && time?[i] is { } t1 && time[i - 1] is { } t0 && t1 > t0)
                raw[i] = (cumulative[i] - cumulative[i - 1]) / (t1 - t0);
            any |= raw[i] is not null;
        }
        if (!any) return null;

        var smoothed = new double?[n];
        for (var i = 0; i < n; i++)
        {
            double sum = 0;
            var count = 0;
            for (var j = Math.Max(0, i - SpeedSmoothingWindow); j <= Math.Min(n - 1, i + SpeedSmoothingWindow); j++)
                if (raw[j] is { } v) { sum += v; count++; }
            smoothed[i] = count > 0 ? sum / count : null;
        }
        return smoothed;
    }

    private static double Lerp(double a, double b, double f) => a + (b - a) * f;

    private static double? Blend(double? a, double? b, double f) => (a, b) switch
    {
        ({ } x, { } y) => Lerp(x, y, f),
        ({ } x, null) => x,
        (null, { } y) => y,
        _ => null,
    };

    private static double? Round(double? v, int digits) => v is { } x ? Math.Round(x, digits) : null;
    private static int? RoundInt(double? v) => v is { } x ? (int)Math.Round(x) : null;

    public static double Haversine(TrackPoint a, TrackPoint b)
    {
        static double Rad(double d) => d * Math.PI / 180;
        var dLat = Rad(b.Lat - a.Lat);
        var dLon = Rad(b.Lon - a.Lon);
        var h = Math.Sin(dLat / 2) * Math.Sin(dLat / 2)
                + Math.Cos(Rad(a.Lat)) * Math.Cos(Rad(b.Lat)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return EarthRadiusM * 2 * Math.Atan2(Math.Sqrt(h), Math.Sqrt(1 - h));
    }
}
