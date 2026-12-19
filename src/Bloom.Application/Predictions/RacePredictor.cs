using Bloom.Application.Routes;
using Bloom.Domain.Routes;

namespace Bloom.Application.Predictions;

/// <summary>Someone's fastest time over a distance.</summary>
public sealed record RaceEffort(string Key, double DistanceM, double Seconds, Guid WorkoutId, DateOnly On);

/// <param name="Exponent">How much slower longer gets: time grows with distance to this power.</param>
/// <param name="Personal">Fitted from their own times; otherwise the population's.</param>
public sealed record RaceCurve(double Exponent, bool Personal);

/// <param name="Seconds">Null when the distance is too far beyond anything they ran.</param>
/// <param name="From">The effort it's worked out from; the longest one when it's too far.</param>
public sealed record RaceEstimate(double? Seconds, RaceEffort From);

/// <summary>Race times by Riegel's formula (#92): T2 = T1 × (D2 / D1) ^ exponent. Pure.</summary>
public static class RacePredictor
{
    public const double PopulationExponent = 1.06;
    /// <summary>Outside this, the times weren't all raced, so they say nothing about how they'd slow down.</summary>
    private const double MinExponent = 1.01;
    private const double MaxExponent = 1.2;
    public const int RecentDays = 84;
    /// <summary>How many times the longest recent effort it still holds.</summary>
    public const double MaxStretch = 4;
    public const int MinChecks = 3;

    /// <summary>Shorter efforts are sprints: they say little about a race.</summary>
    private const double MinDistanceM = 5000;

    /// <summary>The distances it predicts, and predicts from.</summary>
    public static readonly IReadOnlyList<EffortDefinition> Races =
        [.. BestEffortCatalogue.All.Where(d => d.Kind == EffortKind.Distance && d.Target >= MinDistanceM)];

    /// <summary>
    /// The fastest over each distance in [from, to], shortest first. The fastest 5 km inside the fastest 10 km isn't an
    /// effort of its own, so it's left out.
    /// </summary>
    public static IReadOnlyList<RaceEffort> Bests(IEnumerable<RouteBestEfforts> routes, DateOnly from, DateOnly to, TimeZoneInfo zone)
    {
        var bests = routes
            .Select(r => (Route: r, Day: LocalDays.Of(r.StartedAt, zone)))
            .Where(r => r.Day >= from && r.Day <= to)
            .SelectMany(r => r.Route.Efforts.Select(e => (Race: Races.FirstOrDefault(d => d.Key == e.Key), r.Route, r.Day, Effort: e)))
            .Where(x => x.Race is not null)
            .GroupBy(x => x.Race!)
            .Select(g => g.MinBy(x => x.Effort.DurationS))
            .Select(x => new RaceEffort(x.Race!.Key, x.Race.Target, x.Effort.DurationS, x.Route.WorkoutId, x.Day))
            .OrderBy(e => e.DistanceM)
            .ToList();
        return [.. bests.Where(e => !bests.Any(longer => longer.DistanceM > e.DistanceM && longer.WorkoutId == e.WorkoutId))];
    }

    public static RaceCurve Curve(IReadOnlyList<RaceEffort> bests)
    {
        if (bests.Count < 2) return new RaceCurve(PopulationExponent, false);
        var x = bests.Select(e => Math.Log(e.DistanceM)).ToArray();
        var y = bests.Select(e => Math.Log(e.Seconds)).ToArray();
        var (mx, my) = (x.Average(), y.Average());
        var exponent = x.Zip(y, (a, b) => (a - mx) * (b - my)).Sum() / x.Sum(a => (a - mx) * (a - mx));
        return exponent is >= MinExponent and <= MaxExponent ? new RaceCurve(exponent, true) : new RaceCurve(PopulationExponent, false);
    }

    /// <summary>From the effort at the nearest other distance; null when there is none.</summary>
    public static RaceEstimate? Predict(IReadOnlyList<RaceEffort> bests, EffortDefinition race)
    {
        var others = bests.Where(e => e.Key != race.Key).ToList();
        if (others.Count == 0) return null;
        var longest = bests.MaxBy(e => e.DistanceM)!;
        if (race.Target > longest.DistanceM * MaxStretch) return new RaceEstimate(null, longest);
        var from = others.MinBy(e => Math.Abs(Math.Log(race.Target / e.DistanceM)))!;
        return new RaceEstimate(from.Seconds * Math.Pow(race.Target / from.DistanceM, Curve(bests).Exponent), from);
    }

    /// <summary>
    /// Predicts each of their records from only the 12 weeks before it. Records, because a run that wasn't their fastest
    /// wasn't raced. Null with too few to compare.
    /// </summary>
    /// <returns>The median miss as a share of the real time, in %, and how many were compared.</returns>
    public static (double Pct, int Checks)? Backtest(IReadOnlyList<RouteBestEfforts> routes, TimeZoneInfo zone)
    {
        var misses = new List<double>();
        var flagged = BestEffortRecords.Flag(routes);
        var longestOf = routes.ToDictionary(r => r.WorkoutId, r => r.Efforts.Max(e => Races.FirstOrDefault(d => d.Key == e.Key)?.Target ?? 0));
        foreach (var race in Races)
            foreach (var record in flagged.GetValueOrDefault(race.Key) ?? [])
            {
                if (!record.Effort.IsPr || longestOf[record.WorkoutId] > race.Target) continue;
                var day = LocalDays.Of(record.StartedAt, zone);
                var before = Bests(routes, day.AddDays(-RecentDays), day.AddDays(-1), zone).Where(e => e.Key != race.Key).ToList();
                if (Predict(before, race) is { Seconds: { } predicted })
                    misses.Add(Math.Abs(predicted - record.Effort.DurationS) / record.Effort.DurationS * 100);
            }
        return misses.Count < MinChecks ? null : (TrendProjection.Median(misses), misses.Count);
    }
}
