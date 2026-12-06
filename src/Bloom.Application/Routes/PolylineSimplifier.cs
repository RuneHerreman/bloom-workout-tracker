using System.Text;

namespace Bloom.Application.Routes;

/// <summary>Douglas-Peucker line simplification and Google's encoded polyline format: what the heatmap downloads.</summary>
public static class PolylineSimplifier
{
    private const double EarthRadiusM = 6371000;

    /// <summary>
    /// The fewest points that keep the shape within <paramref name="toleranceM"/> metres. If that is still more than
    /// <paramref name="maxPoints"/>, the tolerance is loosened until it fits, so a polyline always has a bounded size.
    /// First and last point are always kept.
    /// </summary>
    public static IReadOnlyList<(double Lat, double Lon)> Simplify(
        IReadOnlyList<(double Lat, double Lon)> points, double toleranceM, int maxPoints)
    {
        var distinct = new List<(double Lat, double Lon)>(points.Count);
        foreach (var p in points)
            if (distinct.Count == 0 || distinct[^1] != p) distinct.Add(p);
        if (distinct.Count <= 2) return distinct;

        // Project to metres around the mean latitude (accurate enough for tolerances of a few metres over a day's route).
        var lat0 = distinct.Average(p => p.Lat) * Math.PI / 180;
        var xs = new double[distinct.Count];
        var ys = new double[distinct.Count];
        for (var i = 0; i < distinct.Count; i++)
        {
            xs[i] = distinct[i].Lon * Math.PI / 180 * Math.Cos(lat0) * EarthRadiusM;
            ys[i] = distinct[i].Lat * Math.PI / 180 * EarthRadiusM;
        }

        var tolerance = toleranceM;
        for (var attempt = 0; attempt < 40; attempt++)
        {
            var keep = DouglasPeucker(xs, ys, tolerance);
            var count = keep.Count(k => k);
            if (count <= maxPoints || count <= 2)
                return [.. distinct.Where((_, i) => keep[i])];
            tolerance *= 1.5;
        }

        return [distinct[0], distinct[^1]];
    }

    private static bool[] DouglasPeucker(double[] x, double[] y, double tolerance)
    {
        var n = x.Length;
        var keep = new bool[n];
        keep[0] = keep[n - 1] = true;

        var stack = new Stack<(int From, int To)>();
        stack.Push((0, n - 1));
        while (stack.Count > 0)
        {
            var (from, to) = stack.Pop();
            var maxDist = -1.0;
            var index = -1;
            for (var i = from + 1; i < to; i++)
            {
                var d = DistanceToSegment(x[i], y[i], x[from], y[from], x[to], y[to]);
                if (d > maxDist) { maxDist = d; index = i; }
            }

            if (index < 0 || maxDist <= tolerance) continue;
            keep[index] = true;
            stack.Push((from, index));
            stack.Push((index, to));
        }

        return keep;
    }

    private static double DistanceToSegment(double px, double py, double ax, double ay, double bx, double by)
    {
        var dx = bx - ax;
        var dy = by - ay;
        var lengthSq = dx * dx + dy * dy;
        if (lengthSq == 0) return Math.Sqrt((px - ax) * (px - ax) + (py - ay) * (py - ay));

        var t = Math.Clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1);
        var cx = ax + t * dx;
        var cy = ay + t * dy;
        return Math.Sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
    }

    /// <summary>Google encoded polyline algorithm, precision 5 (about a metre).</summary>
    public static string Encode(IEnumerable<(double Lat, double Lon)> points)
    {
        var sb = new StringBuilder();
        long prevLat = 0, prevLon = 0;
        foreach (var (lat, lon) in points)
        {
            var la = (long)Math.Round(lat * 1e5, MidpointRounding.AwayFromZero);
            var lo = (long)Math.Round(lon * 1e5, MidpointRounding.AwayFromZero);
            Append(sb, la - prevLat);
            Append(sb, lo - prevLon);
            prevLat = la;
            prevLon = lo;
        }
        return sb.ToString();
    }

    public static IReadOnlyList<(double Lat, double Lon)> Decode(string encoded)
    {
        var points = new List<(double, double)>();
        long lat = 0, lon = 0;
        var i = 0;
        while (i < encoded.Length)
        {
            lat += Next(encoded, ref i);
            lon += Next(encoded, ref i);
            points.Add((lat / 1e5, lon / 1e5));
        }
        return points;
    }

    private static void Append(StringBuilder sb, long delta)
    {
        var v = delta < 0 ? ~(delta << 1) : delta << 1;
        while (v >= 0x20)
        {
            sb.Append((char)((0x20 | (v & 0x1f)) + 63));
            v >>= 5;
        }
        sb.Append((char)(v + 63));
    }

    private static long Next(string s, ref int i)
    {
        long result = 0;
        var shift = 0;
        int b;
        do
        {
            b = s[i++] - 63;
            result |= (long)(b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20 && i < s.Length);
        return (result & 1) != 0 ? ~(result >> 1) : result >> 1;
    }
}
