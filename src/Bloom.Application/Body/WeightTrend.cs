namespace Bloom.Application.Body;

/// <summary>A weigh-in. <see cref="Day"/> is any whole-day index (days since an epoch), so gaps are plain differences.</summary>
public readonly record struct WeighIn(int Day, double Kg)
{
    public static int DayIndex(DateOnly date) => date.DayNumber;
}

public readonly record struct WeightRate(double KgPerWeek, double PctPerWeek);

/// <summary>
/// The body weight trend and weekly rate, ported from <c>frontend/bloom/src/utils/bodyMath.ts</c> (<c>weightTrend</c>,
/// <c>weeklyRate</c>). Both sides are tested against <c>tests/Fixtures/weight-trend.json</c>, so the chart and the
/// expenditure estimate can't drift apart. Doubles on purpose: the same arithmetic as JavaScript numbers.
/// </summary>
public static class WeightTrend
{
    /// <summary>Share of a new reading that goes into the trend (it trails a steady change by about 9 days: see <see cref="Current"/>).</summary>
    public const double Alpha = 0.1;
    public const int RateMinDays = 14;
    public const int RateMinEntries = 6;

    /// <summary>
    /// Exponentially smoothed trend, one value per weigh-in, oldest first. A gap of N days counts as N daily steps
    /// toward the new reading, so a week away doesn't freeze the trend.
    /// </summary>
    public static IReadOnlyList<double> Trend(IEnumerable<WeighIn> points, double alpha = Alpha)
    {
        var sorted = points.OrderBy(p => p.Day).ToList();
        var output = new List<double>(sorted.Count);
        double trend = 0;
        var last = 0;
        for (var i = 0; i < sorted.Count; i++)
        {
            var p = sorted[i];
            if (i == 0) trend = p.Kg;
            else
            {
                var gap = Math.Max(1, p.Day - last);
                trend += (1 - Math.Pow(1 - alpha, gap)) * (p.Kg - trend);
            }
            last = p.Day;
            output.Add(trend);
        }
        return output;
    }

    /// <summary>
    /// What someone weighs now if the change goes on: the last value of <see cref="Trend"/> plus the rate over the days it
    /// trails behind. While losing 0.6 kg a week the trend alone reads about 0.8 kg high, so a projection from it is
    /// more than a week late. How far it trails follows from the days of the weigh-ins: the same smoothing over the day
    /// numbers themselves. Null without weigh-ins.
    /// </summary>
    public static double? Current(IReadOnlyList<WeighIn> points, double? kgPerWeek, double alpha = Alpha)
    {
        if (points.Count == 0) return null;
        var trend = Trend(points, alpha)[^1];
        if (kgPerWeek is not { } rate) return trend;
        // From the first day on, so the numbers stay small enough to be exact.
        var first = points.Min(p => p.Day);
        var lag = points.Max(p => p.Day) - first - Trend(points.Select(p => new WeighIn(p.Day, p.Day - first)), alpha)[^1];
        return trend + rate / 7 * lag;
    }

    /// <summary>
    /// Weekly rate of change: least-squares slope through the weigh-ins. Null until there are at least
    /// <paramref name="minEntries"/> weigh-ins spanning <paramref name="minDays"/> days.
    /// </summary>
    public static WeightRate? WeeklyRate(IReadOnlyList<WeighIn> points, int minEntries = RateMinEntries, int minDays = RateMinDays)
    {
        if (points.Count < minEntries) return null;
        if (points.Max(p => p.Day) - points.Min(p => p.Day) < minDays) return null;
        var n = points.Count;
        var mx = points.Sum(p => (double)p.Day) / n;
        var my = points.Sum(p => p.Kg) / n;
        double num = 0, den = 0;
        foreach (var p in points)
        {
            num += (p.Day - mx) * (p.Kg - my);
            den += (p.Day - mx) * (p.Day - mx);
        }
        var kgPerWeek = num / den * 7;
        return new WeightRate(kgPerWeek, kgPerWeek / my * 100);
    }
}
