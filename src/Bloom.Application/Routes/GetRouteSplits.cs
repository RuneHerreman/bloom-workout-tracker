using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Routes;

/// <param name="WorkoutId">A route is addressed by the id of the workout it belongs to.</param>
/// <param name="Exercise">Which exercise's route (its order in the workout); null: the first.</param>
public sealed record GetRouteSplitsInput(Guid WorkoutId, int? Exercise = null);

/// <param name="Km">1-based; the last one may be a partial kilometre (<paramref name="DistanceM"/> says how long).</param>
/// <param name="PaceSecPerKm">Seconds per kilometre.</param>
/// <param name="AvgHr">Null when the activity has no heart rate in the split.</param>
/// <param name="EleDeltaM">Net elevation change over the split; null without elevation.</param>
public sealed record RouteSplitData(int Km, double DistanceM, double Seconds, double PaceSecPerKm, double AvgSpeedMps, int? AvgHr, double? EleDeltaM);

/// <param name="Splits">Empty without a clock in the file.</param>
public sealed record GetRouteSplitsOutput(Guid WorkoutId, string Sport, IReadOnlyList<RouteSplitData> Splits);

/// <summary>An activity's splits per kilometre, as the activity page's table shows them: pace, average heart rate and elevation change.</summary>
public class GetRouteSplits(IUseCase<GetRouteStreamsInput, GetRouteStreamsOutput> streams) : IUseCase<GetRouteSplitsInput, GetRouteSplitsOutput>
{
    public async Task<GetRouteSplitsOutput> Execute(GetRouteSplitsInput input, CancellationToken ct = default)
    {
        var s = await streams.Execute(new GetRouteStreamsInput(input.WorkoutId, input.Exercise), ct);
        return new GetRouteSplitsOutput(input.WorkoutId, s.Sport, RouteSplits.Compute(s.DistanceM, s.TimeS, s.Hr, s.EleM));
    }
}

/// <summary>The maths behind <see cref="GetRouteSplits"/>: the same rules as the activity page.</summary>
public static class RouteSplits
{
    private const double MinPartM = 100;

    public static IReadOnlyList<RouteSplitData> Compute(double[] distanceM, double?[]? timeS, int?[]? hr, double?[]? eleM, double lengthM = 1000)
    {
        if (timeS is null || distanceM.Length < 2) return [];
        // Only the samples that have a clock can be divided.
        var timed = Enumerable.Range(0, distanceM.Length).Where(i => timeS[i] is not null).ToArray();
        if (timed.Length < 2) return [];
        var xs = timed.Select(i => distanceM[i]).ToArray();
        var ts = timed.Select(i => timeS[i]!.Value).ToArray();

        var total = distanceM[^1];
        var splits = new List<RouteSplitData>();
        for (var k = 0; k * lengthM < total; k++)
        {
            double b0 = k * lengthM, b1 = Math.Min((k + 1) * lengthM, total);
            if (b1 - b0 < MinPartM) break;
            var seconds = Interpolate(xs, ts, b1) - Interpolate(xs, ts, b0);
            if (seconds <= 0) continue;
            int i0 = Nearest(distanceM, b0), i1 = Nearest(distanceM, b1);
            var readings = hr is null ? [] : hr.Skip(i0).Take(i1 - i0 + 1).Where(v => v is not null).Select(v => (double)v!.Value).ToList();
            var e0 = eleM?[i0];
            var e1 = eleM?[i1];
            splits.Add(new RouteSplitData(k + 1, Math.Round(b1 - b0, 1), Math.Round(seconds, 1), Math.Round(seconds / (b1 - b0) * 1000, 1),
                Math.Round((b1 - b0) / seconds, 2), readings.Count == 0 ? null : (int)Math.Round(readings.Average()),
                e0 is not null && e1 is not null ? Math.Round(e1.Value - e0.Value, 1) : null));
        }
        return splits;
    }

    private static int Nearest(double[] xs, double x)
    {
        int lo = 0, hi = xs.Length - 1;
        while (lo < hi)
        {
            var mid = (lo + hi) >> 1;
            if (xs[mid] < x) lo = mid + 1; else hi = mid;
        }
        return lo > 0 && Math.Abs(xs[lo - 1] - x) <= Math.Abs(xs[lo] - x) ? lo - 1 : lo;
    }

    private static double Interpolate(double[] xs, double[] ys, double x)
    {
        var i = Nearest(xs, x);
        var j = xs[i] <= x ? Math.Min(i + 1, xs.Length - 1) : Math.Max(i - 1, 0);
        var (a, b) = i < j ? (i, j) : (j, i);
        var span = xs[b] - xs[a];
        return span <= 0 ? ys[a] : ys[a] + (ys[b] - ys[a]) * (x - xs[a]) / span;
    }
}
