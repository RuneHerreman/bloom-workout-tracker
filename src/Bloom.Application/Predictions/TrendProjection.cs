namespace Bloom.Application.Predictions;

/// <summary>What was lifted on a day.</summary>
public readonly record struct TrendPoint(DateOnly Date, double Value);

/// <param name="TypicalError">The median miss, in the unit of the points.</param>
/// <param name="TypicalErrorPct">The median miss as a share of what happened, in %.</param>
/// <param name="Checks">How many past predictions were compared with what happened.</param>
public sealed record BacktestResult(double TypicalError, double TypicalErrorPct, int Checks);

/// <param name="Rising">Better than flat beyond doubt: the whole range of plausible slopes is above zero.</param>
/// <param name="Sessions">How many points it's drawn through.</param>
public sealed record TrendLine(DateOnly From, double Intercept, double Slope, double Scale, double MeanX, double SpreadX, double Quantile, bool Rising, int Sessions)
{
    public double At(DateOnly date) => Intercept + Slope * X(date);

    /// <summary>8 in 10 sessions are expected within this much of the line.</summary>
    public double SessionMargin(DateOnly date) => Quantile * Scale * Math.Sqrt(1 + Leverage(date));

    /// <summary>The line itself is expected within this much (8 in 10).</summary>
    public double TrendMargin(DateOnly date) => Quantile * Scale * Math.Sqrt(Leverage(date));

    private double Leverage(DateOnly date) => 1d / Sessions + Math.Pow(X(date) - MeanX, 2) / SpreadX;

    private double X(DateOnly date) => TrendProjection.X(From, date);
}

/// <summary>
/// Where a lift is heading (#92): a log-shaped line (gains slow down) through the last 12 weeks, fitted with Theil–Sen so
/// a few odd sessions don't pull it, with an 80% range. Pure.
/// </summary>
public static class TrendProjection
{
    public const int WindowDays = 84;
    /// <summary>Never further ahead than this.</summary>
    public const int HorizonDays = 84;
    /// <summary>Less than eight weeks of training says too little about the next twelve.</summary>
    public const int MinSpanDays = 56;
    public const int MinSessions = 8;
    /// <summary>Not trained for longer than this: the line is about a past that stopped.</summary>
    public const int StaleDays = 28;

    /// <summary>How far ahead the backtest predicts.</summary>
    public const int BacktestDays = 28;
    private const int BacktestSlackDays = 7;
    private const int BacktestWeeks = 52;
    public const int MinChecks = 3;

    /// <summary>How fast gains slow down.</summary>
    private const double LogDays = 28;
    /// <summary>No lift repeats itself more exactly than this, so the range is never a bare line.</summary>
    private const double MinScale = 0.005;

    public static double X(DateOnly from, DateOnly date) => Math.Log(1 + (date.DayNumber - from.DayNumber) / LogDays);

    /// <param name="points">Oldest first, one a day.</param>
    /// <returns>Null with too little, too short or too old a history.</returns>
    public static TrendLine? Fit(IReadOnlyList<TrendPoint> points, DateOnly today)
    {
        var recent = points.Where(p => p.Date <= today && today.DayNumber - p.Date.DayNumber <= WindowDays).ToList();
        if (recent.Count < MinSessions) return null;
        var from = recent[0].Date;
        if (today.DayNumber - from.DayNumber < MinSpanDays || today.DayNumber - recent[^1].Date.DayNumber > StaleDays) return null;

        var x = recent.Select(p => X(from, p.Date)).ToArray();
        var y = recent.Select(p => p.Value).ToArray();
        var slopes = new List<double>(x.Length * (x.Length - 1) / 2);
        for (var i = 0; i < x.Length; i++)
            for (var j = i + 1; j < x.Length; j++)
                slopes.Add((y[j] - y[i]) / (x[j] - x[i]));
        var slope = Median(slopes);
        var intercept = Median(y.Select((v, i) => v - slope * x[i]));

        var freedom = x.Length - 2;
        // 1.4826 × the median deviation is a standard deviation that ignores outliers.
        var scale = Math.Max(1.4826 * Median(y.Select((v, i) => Math.Abs(v - intercept - slope * x[i]))) * Math.Sqrt((double)x.Length / freedom),
            Math.Abs(Median(y)) * MinScale);
        var mean = x.Average();
        var spread = x.Sum(v => (v - mean) * (v - mean));
        const double z = 1.2816;
        var quantile = z + (z * z * z + z) / (4 * freedom); // Student's t
        return new TrendLine(from, intercept, slope, scale, mean, spread, quantile, slope > quantile * scale / Math.Sqrt(spread), x.Length);
    }

    /// <summary>
    /// Predicts every week of the last year from only what was known then, and compares it with the session four weeks
    /// later. Null with too few to compare.
    /// </summary>
    public static BacktestResult? Backtest(IReadOnlyList<TrendPoint> points, DateOnly today)
    {
        var misses = new List<(double Error, double Pct)>();
        for (var week = 0; week < BacktestWeeks; week++)
        {
            var then = today.AddDays(-BacktestDays - 7 * week);
            var target = then.DayNumber + BacktestDays;
            var actual = points.Where(p => p.Date <= today && Math.Abs(p.Date.DayNumber - target) <= BacktestSlackDays)
                .OrderBy(p => Math.Abs(p.Date.DayNumber - target)).Select(p => (TrendPoint?)p).FirstOrDefault();
            if (actual is not { Value: > 0 } happened || Fit(points, then) is not { } line) continue;
            var miss = Math.Abs(line.At(happened.Date) - happened.Value);
            misses.Add((miss, miss / happened.Value * 100));
        }
        return misses.Count < MinChecks ? null : new BacktestResult(Median(misses.Select(m => m.Error)), Median(misses.Select(m => m.Pct)), misses.Count);
    }

    public static double Median(IEnumerable<double> values)
    {
        var sorted = values.Order().ToArray();
        return sorted.Length % 2 == 1 ? sorted[sorted.Length / 2] : (sorted[sorted.Length / 2 - 1] + sorted[sorted.Length / 2]) / 2;
    }
}
