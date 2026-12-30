using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

/// <summary>
/// Turns a parsed track into summary stats, resampled streams and a simplified polyline. Pure maths, no I/O.
/// <para>
/// The distance (haversine, R = 6371 km), elevation gain (<see cref="Climb"/>) and elapsed time (last minus first
/// timestamp) are deliberately the same calculation as the frontend's <c>parseGpx</c>, so a workout shows the same
/// numbers whichever side calculated them. Moving time is new: segments slower than <see cref="MovingSpeedMps"/> count as stopped.
/// </para>
/// <para>
/// A device that measured the distance itself (FIT) is believed over its positions. An activity without GPS has no polyline and no
/// positions in its streams; one without a distance either (a trainer with only a heart-rate strap) is sampled by time.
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
    /// <summary>Without a distance to tell moving from standing: a longer silence between two points is a pause.</summary>
    public const double PauseS = 60;
    public const double PolylineToleranceM = 5;
    /// <summary>A heatmap polyline is capped here: about 1 KB encoded, so a year of runs stays far below 1 MB.</summary>
    public const int MaxPolylinePoints = 200;
    /// <summary>The logbook smooths speed over ±5 points; the streams do the same.</summary>
    private const int SpeedSmoothingWindow = 5;

    public static RouteAnalysis Analyze(IReadOnlyList<TrackPoint> points)
    {
        if (points.Count < 2) throw new InvalidTrackException("The file has fewer than two track points.");

        var gps = points.All(p => p.Lat is not null && p.Lon is not null);
        var measured = points.All(p => p.DistanceM is not null);
        var cumulative = new double[points.Count];
        for (var i = 1; i < points.Count; i++)
            cumulative[i] = measured ? points[i].DistanceM!.Value : gps ? cumulative[i - 1] + Haversine(points[i - 1], points[i]) : 0;
        // Sampled by time: nothing says how far it was, and there is no line to follow either.
        var timed = !gps && cumulative[^1] <= 0;

        var stats = Summarize(points, cumulative, timed);
        var streams = Resample(points, cumulative, gps, timed);
        if (!gps) return new RouteAnalysis(stats, null, streams);

        var simplified = PolylineSimplifier.Simplify([.. points.Select(p => (p.Lat!.Value, p.Lon!.Value))], PolylineToleranceM, MaxPolylinePoints);
        return new RouteAnalysis(stats, PolylineSimplifier.Encode(simplified), streams);
    }

    // ── Stats ────────────────────────────────────────────────────────────────

    private static RouteStats Summarize(IReadOnlyList<TrackPoint> points, double[] cumulative, bool timed)
    {
        double? gain = null, loss = null;
        var heights = points.Select((p, i) => (DistanceM: cumulative[i], p.EleM)).Where(p => p.EleM is not null)
            .Select(p => (p.DistanceM, EleM: p.EleM!.Value)).ToList();
        if (heights.Count > 0) (gain, loss) = Climb.Of(heights);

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
                if (timed ? dt <= PauseS : (cumulative[i] - cumulative[i - 1]) / dt >= MovingSpeedMps) total += dt;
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

    private static RouteStreams Resample(IReadOnlyList<TrackPoint> points, double[] cumulative, bool gps, bool timed)
    {
        var n = points.Count;

        var firstTime = points.FirstOrDefault(p => p.Time is not null)?.Time;
        var time = firstTime is null ? null : points.Select(p => p.Time is { } t ? (t - firstTime.Value).TotalSeconds : (double?)null).ToArray();
        var ele = points.Any(p => p.EleM is not null) ? points.Select(p => p.EleM).ToArray() : null;
        var hr = points.Any(p => p.Hr is > 0) ? points.Select(p => p.Hr is > 0 ? p.Hr : null).ToArray() : null;
        var cad = points.Any(p => p.Cadence is not null) ? points.Select(p => p.Cadence).ToArray() : null;
        var power = points.Any(p => p.PowerW is not null) ? points.Select(p => p.PowerW).ToArray() : null;
        var speed = timed ? null : Speeds(points, cumulative, time);
        // What the samples are spread evenly over: the distance, or the clock when there is no distance.
        var along = timed ? [.. points.Select((_, i) => time?[i] ?? i)] : cumulative;
        var total = along[^1];

        // A track that never moved can't be sampled by distance; keep its two ends so the shape is still valid.
        var samples = total <= 0 ? 2 : timed ? Math.Min(n, MaxSamples) : Math.Clamp((int)Math.Ceiling(total / MinStepM) + 1, 2, MaxSamples);

        var dist = new double[samples];
        var lat = new double[gps ? samples : 0];
        var lon = new double[gps ? samples : 0];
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
                while (seg < n - 2 && along[seg + 1] < target) seg++;
                a = seg;
                b = seg + 1;
                var span = along[b] - along[a];
                f = span <= 0 ? 0 : Math.Clamp((target - along[a]) / span, 0, 1);
            }

            dist[k] = timed ? 0 : Math.Round(target, 1);
            if (gps)
            {
                lat[k] = Math.Round(Lerp(points[a].Lat!.Value, points[b].Lat!.Value, f), 6);
                lon[k] = Math.Round(Lerp(points[a].Lon!.Value, points[b].Lon!.Value, f), 6);
            }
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

    private static double Haversine(TrackPoint a, TrackPoint b)
    {
        static double Rad(double d) => d * Math.PI / 180;
        double latA = a.Lat!.Value, latB = b.Lat!.Value;
        var dLat = Rad(latB - latA);
        var dLon = Rad(b.Lon!.Value - a.Lon!.Value);
        var h = Math.Sin(dLat / 2) * Math.Sin(dLat / 2)
                + Math.Cos(Rad(latA)) * Math.Cos(Rad(latB)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return EarthRadiusM * 2 * Math.Atan2(Math.Sqrt(h), Math.Sqrt(1 - h));
    }
}
