using Bloom.Application.Routes;
using Bloom.Domain.Routes;

namespace Bloom.Application.Predictions;

/// <summary>An all-out effort: metres in seconds.</summary>
public readonly record struct CsEffort(string Key, double DistanceM, double Seconds);

/// <param name="CsMps">Critical speed in metres per second: the pace that can be held steadily.</param>
/// <param name="DPrimeM">D′: the metres that can be run above critical speed.</param>
/// <param name="CsStdErrPct">Standard error of CS as a share of CS, in %. Null with two efforts: a line through two points has no error to measure.</param>
public sealed record CriticalSpeedFit(double CsMps, double DPrimeM, double? CsStdErrPct, int Efforts)
{
    /// <summary>The fit isn't steady enough to lean on: no error to measure, or one above 2%.</summary>
    public bool Provisional => CsStdErrPct is null or > CriticalSpeed.MaxStdErrPct;

    /// <summary>The time a distance takes at the fit: metres beyond D′ at critical speed.</summary>
    public double SecondsFor(double distanceM) => (distanceM - DPrimeM) / CsMps;
}

/// <summary>Why there is no critical speed yet.</summary>
public enum CriticalSpeedGap
{
    /// <summary>Fewer than two efforts between 2 and 15 minutes.</summary>
    NeedsEfforts,
    /// <summary>The longest isn't twice as long as the shortest: the line can't tell speed from distance above it.</summary>
    NeedsSpread,
    /// <summary>The efforts don't fit the model (D′ comes out zero or negative).</summary>
    NoFit,
}

/// <param name="Fit">Null when there is none; <paramref name="Gap"/> says why.</param>
public sealed record CriticalSpeedResult(CriticalSpeedFit? Fit, CriticalSpeedGap? Gap, IReadOnlyList<CsEffort> Used);

/// <summary>
/// Critical speed and D′ (#325): distance = CS × time + D′ through the best efforts of about 2 to 15 minutes (Jones and
/// Vanhatalo 2017). Fitted as distance on time, the dependent variable being the one with the error, so the error is
/// minimised along distance. Pure.
/// </summary>
public static class CriticalSpeed
{
    public const double MinSeconds = 120;
    public const double MaxSeconds = 900;
    /// <summary>The longest effort must last at least this many times the shortest.</summary>
    public const double MinSpread = 2;
    public const double MaxStdErrPct = 2;
    /// <summary>The range is this many standard errors either side.</summary>
    private const double RangeSigmas = 2;

    /// <summary>Distance = CS × time + D′ by least squares. Null when it doesn't describe a runner: CS or D′ not above zero.</summary>
    public static CriticalSpeedFit? Fit(IReadOnlyList<CsEffort> efforts)
    {
        if (efforts.Count < 2) return null;
        var t = efforts.Select(e => e.Seconds).ToArray();
        var d = efforts.Select(e => e.DistanceM).ToArray();
        var (mt, md) = (t.Average(), d.Average());
        var spread = t.Sum(v => (v - mt) * (v - mt));
        if (spread == 0) return null;
        var cs = t.Zip(d, (a, b) => (a - mt) * (b - md)).Sum() / spread;
        var dPrime = md - cs * mt;
        if (cs <= 0 || dPrime <= 0) return null;

        double? error = null;
        if (efforts.Count > 2)
        {
            var sumSquares = t.Zip(d, (a, b) => Math.Pow(b - (dPrime + cs * a), 2)).Sum();
            error = Math.Sqrt(sumSquares / (efforts.Count - 2) / spread) / cs * 100;
        }
        return new CriticalSpeedFit(cs, dPrime, error, efforts.Count);
    }

    /// <summary>The efforts that count (2 to 15 minutes), and a fit when there are enough of them.</summary>
    public static CriticalSpeedResult From(IEnumerable<CsEffort> bests)
    {
        var used = bests.Where(e => e.Seconds is >= MinSeconds and <= MaxSeconds).OrderBy(e => e.Seconds).ToList();
        if (used.Count < 2) return new CriticalSpeedResult(null, CriticalSpeedGap.NeedsEfforts, used);
        if (used[^1].Seconds < MinSpread * used[0].Seconds) return new CriticalSpeedResult(null, CriticalSpeedGap.NeedsSpread, used);
        return Fit(used) is { } fit
            ? new CriticalSpeedResult(fit, null, used)
            : new CriticalSpeedResult(null, CriticalSpeedGap.NoFit, used);
    }

    /// <summary>The fastest over each running distance in [from, to], shortest first.</summary>
    public static IReadOnlyList<CsEffort> Bests(IEnumerable<RouteBestEfforts> routes, DateOnly from, DateOnly to, TimeZoneInfo zone) =>
        routes
            .Select(r => (Route: r, Day: LocalDays.Of(r.StartedAt, zone)))
            .Where(r => r.Day >= from && r.Day <= to)
            .SelectMany(r => r.Route.Efforts.Select(e => (Def: BestEffortCatalogue.Find(e.Key), Effort: e)))
            .Where(x => x.Def is { Kind: EffortKind.Distance, Sport: EffortSport.Running })
            .GroupBy(x => x.Def!)
            .Select(g => new CsEffort(g.Key.Key, g.Key.Target, g.Min(x => x.Effort.DurationS)))
            .OrderBy(e => e.DistanceM)
            .ToList();

    /// <summary>How critical speed and Riegel each predicted one race over their own records.</summary>
    /// <param name="CsMissPct">Median miss as a share of the real time, in %.</param>
    public sealed record Comparison(string Key, string Label, double CsMissPct, double RiegelMissPct, int Checks);

    /// <summary>
    /// For the person's 5 km and 10 km records: both methods predict from only the 12 weeks before it, and are compared on the
    /// records they both could predict. A race with fewer than <see cref="RacePredictor.MinChecks"/> of them is left out.
    /// </summary>
    public static IReadOnlyList<Comparison> Backtest(IReadOnlyList<RouteBestEfforts> routes, TimeZoneInfo zone)
    {
        var flagged = BestEffortRecords.Flag(routes);
        var longestOf = routes.ToDictionary(r => r.WorkoutId, r => r.Efforts.Max(e => RacePredictor.Races.FirstOrDefault(d => d.Key == e.Key)?.Target ?? 0));
        var comparisons = new List<Comparison>();
        foreach (var race in RacePredictor.Races.Where(r => r.Key is "5k" or "10k"))
        {
            var (cs, riegel) = (new List<double>(), new List<double>());
            foreach (var record in flagged.GetValueOrDefault(race.Key) ?? [])
            {
                if (!record.Effort.IsPr || longestOf[record.WorkoutId] > race.Target) continue;
                var day = LocalDays.Of(record.StartedAt, zone);
                var (from, to) = (day.AddDays(-RacePredictor.RecentDays), day.AddDays(-1));
                var byCs = From(Bests(routes, from, to, zone).Where(e => e.Key != race.Key)).Fit;
                var byRiegel = RacePredictor.Predict(RacePredictor.Bests(routes, from, to, zone).Where(e => e.Key != race.Key).ToList(), race);
                if (byCs is null || byRiegel is not { Seconds: { } riegelSeconds }) continue;
                var real = record.Effort.DurationS;
                cs.Add(Math.Abs(byCs.SecondsFor(race.Target) - real) / real * 100);
                riegel.Add(Math.Abs(riegelSeconds - real) / real * 100);
            }
            if (cs.Count >= RacePredictor.MinChecks)
                comparisons.Add(new Comparison(race.Key, race.Label, TrendProjection.Median(cs), TrendProjection.Median(riegel), cs.Count));
        }
        return comparisons;
    }
}
