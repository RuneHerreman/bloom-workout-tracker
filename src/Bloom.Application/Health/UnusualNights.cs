namespace Bloom.Application.Health;

/// <summary>The overnight signals that can be unusual, all on their high side.</summary>
public enum NightSignal
{
    RestingHr,
    RespiratoryRate,
    SkinTemperature,
}

/// <summary>
/// Unusual nights (#324): at least two overnight signals far above your own normal, two nights in a row. Pure, so the
/// false-alarm rate on /methods is measured on simulated series.
/// </summary>
public static class UnusualNights
{
    public const int BaselineNights = 60;
    public const int MinNights = 30;
    public const int NightsInARow = 2;
    /// <summary>Signals that must be off on a night.</summary>
    public const int MinSignals = 2;
    private const double OffSds = 2;

    // shortcut: a floor on the robust SD, because whole-bpm resting heart rates can have a spread of 0 and then any
    // change at all would be "off". Our own choice; revisit with real data.
    private static double SmallestSd(NightSignal signal) => signal switch
    {
        NightSignal.RestingHr => 1,
        NightSignal.RespiratoryRate => 0.3,
        _ => 0.15,
    };

    /// <summary>
    /// The signals that were high on the two nights up to <paramref name="last"/>, or none unless each of those nights had
    /// at least two. Both nights are held against the 60 nights before them.
    /// </summary>
    /// <param name="signals">One source per signal, at most one reading per night.</param>
    public static IReadOnlyList<NightSignal> Find(IReadOnlyDictionary<NightSignal, List<Reading>> signals, DateOnly last)
    {
        var first = last.AddDays(1 - NightsInARow);
        var high = new List<(NightSignal Signal, DateOnly Night)>();
        foreach (var (signal, readings) in signals)
        {
            var baseline = readings.Where(r => r.Date >= first.AddDays(-BaselineNights) && r.Date < first).Select(r => r.Value).Order().ToList();
            if (baseline.Count < MinNights) continue;
            var median = Median(baseline);
            var sd = Math.Max(1.4826 * Median([.. baseline.Select(v => Math.Abs(v - median)).Order()]), SmallestSd(signal));
            high.AddRange(readings.Where(r => r.Date >= first && r.Date <= last && r.Value - median > OffSds * sd + 1e-9)
                .Select(r => (signal, r.Date)));
        }
        var nights = high.GroupBy(h => h.Night).Count(n => n.Count() >= MinSignals);
        return nights == NightsInARow ? [.. high.Select(h => h.Signal).Distinct().Order()] : [];
    }

    private static double Median(List<double> sorted)
    {
        var mid = sorted.Count / 2;
        return sorted.Count % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
}
