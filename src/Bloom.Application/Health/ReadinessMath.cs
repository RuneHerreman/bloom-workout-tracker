namespace Bloom.Application.Health;

/// <summary>One day's value of one signal.</summary>
public readonly record struct Reading(DateOnly Date, double Value);

/// <param name="SwcFactor">
/// How wide "normal" is: the baseline ± this many SDs of the 7-day rolling mean. At 1 about two ordinary weeks in three
/// fall inside. HRV-guided training studies often use 0.5 (e.g. Vesterinen et al. 2016, Med Sci Sports Exerc 48:1347),
/// but that calls most ordinary weeks unusual: for sleep the range was minutes wide.
/// </param>
public sealed record ReadinessOptions(double SwcFactor = 1);

public enum SignalState
{
    Below,
    Within,
    Above,
}

public enum BaselineState
{
    NoData,
    Building,
    Provisional,
    Stable,
}

/// <summary>A signal against its own normal range, in the unit it was computed in (ln for HRV).</summary>
/// <param name="Days">Days with a reading in the baseline window.</param>
/// <param name="State">Null while the baseline is building or the last week has too few readings.</param>
/// <param name="Z">How many SDs of a 7-day mean this week is from the baseline, at most <see cref="ReadinessMath.MaxZ"/> either way; null without a state.</param>
public sealed record SignalAssessment(BaselineState Baseline, int Days, double? Week, double? Mean, double? Low, double? High, SignalState? State, double? Z = null);

/// <summary>
/// The statistics behind readiness (#88): a 7-day mean against your own rolling baseline. Pure, so it is tested on
/// synthetic series.
/// </summary>
public static class ReadinessMath
{
    public const int WindowDays = 60;
    public const int WeekDays = 7;
    public const int ProvisionalDays = 14;
    public const int StableDays = 30;
    /// <summary>Fewer readings than this in a week say nothing about the week.</summary>
    public const int MinWeekReadings = 3;

    /// <summary>A reading this many robust SDs from the median is unusual; a lone one doesn't count towards the week.</summary>
    private const double UnusualSds = 2;
    private const double Epsilon = 1e-9;

    /// <summary>One signal can't count for more than this many SDs in the combined score, however far off it is.</summary>
    public const double MaxZ = 3;
    /// <summary>The combined score from which readiness is reduced: about 1 ordinary day in 10.</summary>
    public const double ReducedFrom = 1.3;
    /// <summary>The combined score from which readiness is low, when two signals are off: about 1 ordinary day in 50.</summary>
    public const double LowFrom = 2.15;

    /// <summary>
    /// The signals together: each one's distance from normal, counted towards its worse side, added up and divided by
    /// √(number of signals), so the score spreads the same with one signal as with three. Judging every signal on its own
    /// instead flags most ordinary days, because with three tries one of them is nearly always a bit off.
    /// </summary>
    public static double Combined(IReadOnlyCollection<double> worse) => worse.Count == 0 ? 0 : worse.Sum() / Math.Sqrt(worse.Count);

    /// <param name="readings">At most one per day; days outside the window are ignored.</param>
    /// <param name="baselineDays">
    /// How far back the baseline reaches; readiness counts days over <see cref="WindowDays"/>. The week being judged isn't
    /// part of its own baseline, or a real change would hide half of itself.
    /// </param>
    public static SignalAssessment Assess(IEnumerable<Reading> readings, DateOnly date, ReadinessOptions options, int baselineDays = WindowDays)
    {
        var window = Between(readings, date.AddDays(1 - WindowDays), date);
        if (window.Count == 0) return new SignalAssessment(BaselineState.NoData, 0, null, null, null, null, null);

        var state = window.Count >= StableDays ? BaselineState.Stable
            : window.Count >= ProvisionalDays ? BaselineState.Provisional
            : BaselineState.Building;
        var week = Between(window, date.AddDays(1 - WeekDays), date);
        if (state == BaselineState.Building || week.Count < MinWeekReadings)
            return new SignalAssessment(state, window.Count, null, null, null, null, null);

        // 14 days in the window leave at least 7 before this week; a shorter baseline can have a gap there.
        var before = Between(window, date.AddDays(1 - WindowDays), date.AddDays(-WeekDays));
        var recent = Between(before, date.AddDays(1 - baselineDays), date);
        var baseline = recent.Count >= WeekDays ? recent : before;

        var mean = baseline.Average(r => r.Value);
        var sd = WeekSd(baseline);
        var swc = options.SwcFactor * sd;
        var weekMean = WithoutLoneUnusual(week, baseline).Average(r => r.Value);
        var difference = weekMean - mean;
        var outside = Math.Abs(difference) > Epsilon && Math.Abs(difference) >= swc - Epsilon;
        var z = Math.Abs(difference) <= Epsilon ? 0 : sd <= Epsilon ? Math.Sign(difference) * MaxZ : Math.Clamp(difference / sd, -MaxZ, MaxZ);
        return new SignalAssessment(state, window.Count, weekMean, mean, mean - swc, mean + swc,
            !outside ? SignalState.Within : difference < 0 ? SignalState.Below : SignalState.Above, z);
    }

    /// <summary>
    /// How far a 7-day mean usually lands from the baseline mean: the SD of the rolling 7-day means, but at least what
    /// days that have nothing to do with each other would give (a short baseline holds too few weeks to see it), widened
    /// for the baseline mean being an estimate too.
    /// </summary>
    private static double WeekSd(List<Reading> baseline)
    {
        var independent = Sd([.. baseline.Select(r => r.Value)]) / Math.Sqrt(WeekDays);
        return Math.Max(Sd(RollingMeans(baseline)), independent) * Math.Sqrt(1 + (double)WeekDays / baseline.Count);
    }

    /// <summary>
    /// How much the readings swing from day to day (#253): the coefficient of variation (SD ÷ mean × 100) of the last 7 days
    /// against the same of every week of the last 60, in the same way as <see cref="Assess"/>: the same baseline states, the
    /// same smallest worthwhile change, and a lone unusual day left out of the week. Of lnRMSSD for HRV. Pure.
    /// </summary>
    /// <param name="leaveOut">Days that say nothing about the usual swing (being sick, #395).</param>
    /// <returns><see cref="SignalAssessment.Week"/> is this week's CV and <see cref="SignalAssessment.Mean"/> the usual.</returns>
    public static SignalAssessment AssessVariation(
        IEnumerable<Reading> readings, DateOnly date, ReadinessOptions options, Func<DateOnly, bool>? leaveOut = null)
    {
        var window = Between(readings, date.AddDays(1 - WindowDays), date);
        if (window.Count == 0) return new SignalAssessment(BaselineState.NoData, 0, null, null, null, null, null);

        var state = window.Count >= StableDays ? BaselineState.Stable
            : window.Count >= ProvisionalDays ? BaselineState.Provisional
            : BaselineState.Building;
        var week = Between(window, date.AddDays(1 - WeekDays), date);
        var usual = RollingVariation(leaveOut is null ? window : [.. window.Where(r => !leaveOut(r.Date))]);
        if (state == BaselineState.Building || week.Count < MinWeekReadings || usual.Count < 2)
            return new SignalAssessment(state, window.Count, null, null, null, null, null);

        var mean = usual.Average();
        var swc = options.SwcFactor * Sd(usual);
        var current = Variation(WithoutLoneUnusual(week, window));
        var difference = current - mean;
        var outside = Math.Abs(difference) > Epsilon && Math.Abs(difference) >= swc - Epsilon;
        return new SignalAssessment(state, window.Count, current, mean, mean - swc, mean + swc,
            !outside ? SignalState.Within : difference < 0 ? SignalState.Below : SignalState.Above);
    }

    private static double Variation(List<Reading> readings)
    {
        var mean = readings.Average(r => r.Value);
        return Math.Abs(mean) < Epsilon ? 0 : Sd([.. readings.Select(r => r.Value)]) / Math.Abs(mean) * 100;
    }

    /// <summary>The coefficient of variation of the trailing 7 days on every day that has enough readings behind it.</summary>
    private static List<double> RollingVariation(List<Reading> readings)
    {
        var values = new List<double>();
        if (readings.Count == 0) return values;
        for (var end = readings[0].Date; end <= readings[^1].Date; end = end.AddDays(1))
        {
            var week = Between(readings, end.AddDays(1 - WeekDays), end);
            if (week.Count >= MinWeekReadings) values.Add(Variation(week));
        }
        return values;
    }

    /// <summary>
    /// The week without its one unusual day: a single bad (or great) night can't move the 7-day state, but two or more are
    /// a pattern and all count.
    /// </summary>
    private static List<Reading> WithoutLoneUnusual(List<Reading> week, List<Reading> baseline)
    {
        var median = Median(baseline.Select(r => r.Value));
        var sd = 1.4826 * Median(baseline.Select(r => Math.Abs(r.Value - median)));
        var usual = week.Where(r => Math.Abs(r.Value - median) <= UnusualSds * sd + Epsilon).ToList();
        return usual.Count == week.Count - 1 ? usual : week;
    }

    /// <summary>The trailing 7-day mean on every day that has enough readings behind it.</summary>
    private static List<double> RollingMeans(List<Reading> readings)
    {
        var means = new List<double>();
        for (var end = readings[0].Date; end <= readings[^1].Date; end = end.AddDays(1))
        {
            var week = Between(readings, end.AddDays(1 - WeekDays), end);
            if (week.Count >= MinWeekReadings) means.Add(week.Average(r => r.Value));
        }
        return means;
    }

    private static List<Reading> Between(IEnumerable<Reading> readings, DateOnly from, DateOnly to) =>
        [.. readings.Where(r => r.Date >= from && r.Date <= to).OrderBy(r => r.Date)];

    private static double Sd(List<double> values)
    {
        if (values.Count < 2) return 0;
        var mean = values.Average();
        return Math.Sqrt(values.Sum(v => (v - mean) * (v - mean)) / (values.Count - 1));
    }

    private static double Median(IEnumerable<double> values)
    {
        var sorted = values.Order().ToList();
        var mid = sorted.Count / 2;
        return sorted.Count % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
}
