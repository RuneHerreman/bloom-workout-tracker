using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

/// <summary>
/// Finds the fastest stretches inside an activity's streams: the quickest 400 m, 1 k, 5 k, 10 k, half and full marathon of a
/// run, and the best 5/20/60 minutes of a ride (average power when the file has a power meter, else average speed). Pure maths, no I/O.
/// <list type="bullet">
/// <item>Sliding window over the resampled streams, in both directions (every sample as the start, and every sample as the
/// end), interpolating between samples, so the window is exactly the distance (or duration) asked for.</item>
/// <item>Only distances the activity covers: a 4.2 km run has no 5 k, a 40 minute ride has no 60 minute effort.</item>
/// <item>GPS glitches: a stretch between two samples covered faster than a human could (<see cref="MaxRunSpeedMps"/> on foot,
/// <see cref="MaxRideSpeedMps"/> on a bike) or without the clock moving is not trusted, and no window containing one counts.</item>
/// <item>The clock is elapsed time: a pause inside a window slows it down, so a stop never produces a record.</item>
/// <item>Power windows need power readings for <see cref="MinPowerCoverage"/> of their time (dropouts don't count as zero); readings above
/// <see cref="MaxPowerW"/> are meter glitches.</item>
/// </list>
/// </summary>
public static class BestEffortCalculator
{
    /// <summary>Bump when the calculation changes what it stores; the recalculation job then redoes older routes.</summary>
    public const int Version = 1;

    /// <summary>Faster than this (43 km/h, a sprint record) between two samples is a glitch on foot.</summary>
    public const double MaxRunSpeedMps = 12;
    /// <summary>Faster than this (108 km/h) between two samples is a glitch on a bike.</summary>
    public const double MaxRideSpeedMps = 30;
    public const double MinPowerCoverage = 0.9;
    public const double MaxPowerW = 2500;

    private const double Epsilon = 1e-9;

    public static BestEfforts Calculate(string sport, RouteStreams streams) => Calculate(BestEffortCatalogue.SportOf(sport), streams);

    public static BestEfforts Calculate(EffortSport kind, RouteStreams streams)
    {
        var efforts = new List<BestEffort>();
        if (kind != EffortSport.None && streams.TimeS is { } time && Track.TryCreate(streams, time, kind == EffortSport.Running ? MaxRunSpeedMps : MaxRideSpeedMps) is { } track)
        {
            var hasPower = streams.PowerW is not null;
            foreach (var def in BestEffortCatalogue.All.Where(d => d.Sport == kind))
            {
                // Rides have power efforts when there is a meter, speed efforts when there is not.
                if ((def.Kind == EffortKind.Power && !hasPower) || (def.Kind == EffortKind.Speed && hasPower)) continue;
                if (track.Best(def) is { } best) efforts.Add(best);
            }
        }
        return BestEfforts.Create(Version, kind.ToString(), efforts);
    }

    private readonly record struct Pos(int Lo, int Hi, double F);

    private sealed class Track
    {
        private readonly double[] _dist;
        private readonly double[] _t;
        /// <summary>Number of untrustworthy segments among segments 1..i (segment i runs from sample i-1 to i).</summary>
        private readonly int[] _speedBad;
        /// <summary>Number of segments with a missing or backwards clock among 1..i.</summary>
        private readonly int[] _clockBad;
        private readonly double[]? _energy;
        private readonly double[]? _known;

        private Track(double[] dist, double[] t, int[] speedBad, int[] clockBad, double[]? energy, double[]? known)
        {
            _dist = dist; _t = t; _speedBad = speedBad; _clockBad = clockBad; _energy = energy; _known = known;
        }

        public static Track? TryCreate(RouteStreams s, double?[] time, double maxSpeed)
        {
            var n = s.Count;
            var first = Array.FindIndex(time, v => v is not null);
            if (first < 0) return null;

            // A monotone clock for searching: gaps and backwards steps hold the previous value (those segments are marked bad below).
            var t = new double[n];
            var clockBad = new int[n];
            var speedBad = new int[n];
            var energy = s.PowerW is null ? null : new double[n];
            var known = s.PowerW is null ? null : new double[n];
            t[0] = time[0] ?? time[first]!.Value;
            for (var i = 1; i < n; i++)
            {
                var previous = t[i - 1];
                var ok = time[i] is { } now && time[i - 1] is { } before && now >= before;
                t[i] = ok ? time[i]!.Value : previous;
                var dt = t[i] - previous;
                var dd = s.DistanceM[i] - s.DistanceM[i - 1];

                var glitch = !ok || (dd > Epsilon && (dt <= Epsilon || dd / dt > maxSpeed));
                clockBad[i] = clockBad[i - 1] + (ok ? 0 : 1);
                speedBad[i] = speedBad[i - 1] + (glitch ? 1 : 0);

                if (energy is not null && known is not null)
                {
                    energy[i] = energy[i - 1];
                    known[i] = known[i - 1];
                    if (ok && SegmentPower(s.PowerW![i - 1], s.PowerW[i]) is { } p)
                    {
                        energy[i] += p * dt;
                        known[i] += dt;
                    }
                }
            }
            return new Track(s.DistanceM, t, speedBad, clockBad, energy, known);
        }

        private static double? SegmentPower(int? a, int? b)
        {
            double? pa = a is { } x && x <= MaxPowerW ? x : null;
            double? pb = b is { } y && y <= MaxPowerW ? y : null;
            return (pa, pb) switch
            {
                ({ } u, { } v) => (u + v) / 2,
                ({ } u, null) => u,
                (null, { } v) => v,
                _ => null,
            };
        }

        public BestEffort? Best(EffortDefinition def)
        {
            var axis = def.Kind == EffortKind.Distance ? _dist : _t;
            var span = axis[^1] - axis[0];
            if (span + Epsilon < def.Target) return null;

            BestEffort? best = null;
            void Consider(Pos start, Pos end)
            {
                if (Evaluate(def, start, end) is { } candidate && (best is null || BestEffortCatalogue.IsBetter(def.Kind, candidate, best)))
                    best = candidate;
            }

            for (var a = 0; a < axis.Length; a++)
            {
                var endX = axis[a] + def.Target;
                if (endX > axis[^1] + Epsilon) break;
                Consider(Locate(axis, axis[a]), Locate(axis, endX));
            }
            for (var b = axis.Length - 1; b >= 0; b--)
            {
                var startX = axis[b] - def.Target;
                if (startX < axis[0] - Epsilon) break;
                Consider(Locate(axis, Math.Max(axis[0], startX)), Locate(axis, axis[b]));
            }
            return best;
        }

        private BestEffort? Evaluate(EffortDefinition def, Pos start, Pos end)
        {
            if (end.Hi <= start.Lo) return null;
            var bad = def.Kind == EffortKind.Power ? _clockBad : _speedBad;
            if (bad[end.Hi] - bad[start.Lo] != 0) return null;

            var startT = Interp(_t, start);
            var startD = Interp(_dist, start);
            var distance = Interp(_dist, end) - startD;
            var duration = Interp(_t, end) - startT;
            if (duration <= Epsilon) return null;

            int? power = null;
            switch (def.Kind)
            {
                case EffortKind.Distance:
                    distance = def.Target;
                    break;
                case EffortKind.Power:
                    var known = Interp(_known!, end) - Interp(_known!, start);
                    if (known < duration * MinPowerCoverage || known <= Epsilon) return null;
                    power = (int)Math.Round((Interp(_energy!, end) - Interp(_energy!, start)) / known);
                    duration = def.Target;
                    break;
                default:
                    if (distance <= Epsilon) return null; // indoors without a speed sensor
                    duration = def.Target;
                    break;
            }

            return BestEffort.Create(def.Key, start.Lo, end.Hi, Math.Round(startD, 1), Math.Round(startT, 1),
                Math.Round(distance, 1), Math.Round(duration, 1), Math.Round(distance / duration, 3), power);
        }

        /// <summary>The samples around <paramref name="x"/> on an increasing axis and how far between them it lies.</summary>
        private static Pos Locate(double[] axis, double x)
        {
            int lo = 0, hi = axis.Length - 1;
            while (lo < hi)
            {
                var mid = (lo + hi) / 2;
                if (axis[mid] >= x) hi = mid; else lo = mid + 1;
            }
            // lo = first sample at or beyond x (or the last one, when x is a rounding error past the end)
            if (lo == 0 || axis[lo] <= x) return new Pos(lo, lo, 0);
            var before = lo - 1;
            return new Pos(before, lo, (x - axis[before]) / (axis[lo] - axis[before]));
        }

        private static double Interp(double[] values, Pos p) =>
            p.Lo == p.Hi ? values[p.Lo] : values[p.Lo] + (values[p.Hi] - values[p.Lo]) * p.F;
    }
}
