namespace Bloom.Application.Insights;

/// <summary>One series of a performance measure, such as one lift. Each series is compared with its own trend only.</summary>
/// <param name="LnByDay">The natural logarithm of the day's performance, so that differences are percentages.</param>
public sealed record PerformanceSeries(IReadOnlyDictionary<DateOnly, double> LnByDay);

public enum PredictorKind
{
    /// <summary>Days are 1 (in the group) or 0 (not): the effect is the difference between the two.</summary>
    Grouped,
    /// <summary>Days have an amount: the effect is per <see cref="Predictor.Step"/> more of it.</summary>
    Slope,
}

/// <param name="Step">How much more the effect is for; 1 for a group.</param>
public sealed record Predictor(string Key, PredictorKind Kind, IReadOnlyDictionary<DateOnly, double> ByDay, double Step = 1);

/// <param name="CountsDays">
/// Its days count towards <see cref="EngineResult.MostDays"/>, the training days the page says are still needed. False for
/// the nights (#322): a person with a year of nights and three sessions still needs training days.
/// </param>
public sealed record Outcome(string Key, IReadOnlyList<PerformanceSeries> Series, bool CountsDays = true);

/// <summary>An effect that passed every check. Effect, Low and High are differences in ln performance.</summary>
/// <param name="Low">Bottom of the 90% confidence interval.</param>
/// <param name="Days">Training days it's based on.</param>
/// <param name="GroupDays">How many of those are in the group; null for a slope.</param>
/// <param name="Points">Those days, oldest first.</param>
/// <param name="Weeks">How many weeks in a row it passed, this one included (<see cref="InsightEngine.InARow"/>).</param>
/// <param name="Exaggeration">How many times too big the effect probably is, as it only just passed (<see cref="InsightEngine.Exaggeration"/>); null when not by much.</param>
public sealed record Association(
    string Outcome, string Predictor, double Effect, double Low, double High, int Days, int? GroupDays, DateOnly From, DateOnly To, double PValue,
    IReadOnlyList<AssociationPoint> Points, int Weeks = 1, double? Exaggeration = null);

/// <param name="X">In the group (1) or not (0); for a slope, how far the predictor was from its own trend.</param>
/// <param name="Y">How far the performance was from its own trend, in ln.</param>
public sealed record AssociationPoint(DateOnly Date, double X, double Y);

/// <param name="Tested">How many pairs had enough data to test; 0 means not enough data.</param>
/// <param name="MostDays">The most training days any pair had.</param>
/// <param name="Detectable">For every pair tested without an insight: the smallest effect that would have shown up.</param>
public sealed record EngineResult(IReadOnlyList<Association> Associations, int Tested, int MostDays, IReadOnlyList<DetectableEffect>? Detectable = null);

/// <summary>The smallest effect a pair's data could have found (80% power), as a difference in ln performance per <see cref="Predictor.Step"/>.</summary>
public sealed record DetectableEffect(string Outcome, string Predictor, double Effect);

/// <summary>
/// Finds what goes together with how someone performs, in their own data (#90). Pure. Both the performance and the
/// predictor are taken relative to their own trend (a local line over ±4 weeks), so progress over time isn't mistaken for
/// an effect; then one is regressed on the other (Robinson 1988, Econometrica 56:931). A training day is the unit: lifts
/// on the same day aren't independent. Explained to the user on /methods#insights.
/// </summary>
public static class InsightEngine
{
    public const int MinDays = 20;
    public const int MinGroupDays = 8;
    /// <summary>Four weeks either side.</summary>
    public const int TrendDays = 28;
    /// <summary>
    /// The share of one analysis' insights allowed to be flukes (Benjamini–Hochberg). Stricter than the 1 in 10 aimed for,
    /// as insights are worked out again every week and each time is another chance for a fluke (#247).
    /// </summary>
    public const double FalseDiscoveryRate = 0.05;
    /// <summary>
    /// The rate for the nights (#322), stricter as they're daily: two weeks in a row then share nearly all of their data, so
    /// asking for them again protects little. A year of weekly looks at 0.05 with two weeks in a row fooled 15% of simulated
    /// people, at 0.03 9%, at 0.02 5% (`InsightEngineTests`).
    /// </summary>
    public const double NightFalseDiscoveryRate = 0.02;
    /// <summary>The smallest worthwhile change, in within-person SDs of the outcome.</summary>
    public const double SwcFactor = 0.2;

    /// <summary>From this many times too big on, "How do we know?" says the real size is probably smaller (#314).</summary>
    public const double TooBig = 1.25;
    /// <summary>Further than this it can't say by how much, only that it's much smaller.</summary>
    public const double MuchTooBig = 3;

    /// <summary>The chance of finding an effect of the detectable size.</summary>
    public const double Power = 0.8;

    /// <summary>
    /// The share of a pair's days the load has to be known on before it is taken out. Adjusting drops the days without
    /// it, and with load only known for the last months that threw most of the year away (a real link was then found for
    /// 7 in 100 instead of all).
    /// </summary>
    public const double LoadCoverage = 0.9;

    /// <summary>
    /// Weeks in a row before an insight is shown, as an early sign. Every weekly look is another chance for a fluke, and
    /// two weeks in a row use nearly the same data: in simulations without any real link, 31% saw one within three years.
    /// </summary>
    public const int EarlyWeeks = 2;

    /// <summary>Weeks in a row before an insight is steady: 8% fooled within three years, at the cost of finding real links later.</summary>
    public const int SteadyWeeks = 8;

    private const int Resamples = 2000;
    /// <summary>Always the same resamples: the same data always gives the same insights.</summary>
    private const int Seed = 90;
    /// <summary>A point that sets its own trend almost alone says nothing about deviations from it.</summary>
    private const double MaxLeverage = 0.9;
    private const double Tiny = 1e-12;

    /// <param name="questions">Each outcome with what might go together with it. All count as tries, so ask them at once.</param>
    /// <param name="falseDiscoveryRate">Only tests pass another, to compare with.</param>
    /// <param name="adjustment">
    /// A common cause chosen in advance (training fatigue, #250): taken out of every predictor and the performance, after
    /// their own trends, before they're compared. Not for the pair of itself. Null tests everything as it is.
    /// </param>
    /// <param name="weekdays">Only tests switch it off, to compare: takes the weekend's own level out first.</param>
    public static EngineResult Find(
        IEnumerable<(Outcome Outcome, List<Predictor> Predictors)> questions, double falseDiscoveryRate = FalseDiscoveryRate, Predictor? adjustment = null,
        bool weekdays = true)
    {
        var fits = new List<Fit>();
        var mostDays = 0;
        foreach (var (outcome, predictors) in questions)
            foreach (var predictor in predictors)
            {
                var days = Residuals(outcome, predictor, adjustment, weekdays, out var used);
                if (outcome.CountsDays) mostDays = Math.Max(mostDays, days.Count);
                if (Regress(outcome, predictor, days, used) is { } fit) fits.Add(fit);
            }

        var (discoveries, threshold) = Discoveries(fits, falseDiscoveryRate);
        var found = discoveries
            .Where(f => Worthwhile(f))
            .Select(f => ToAssociation(f, Interval(f)) with { Exaggeration = Exaggeration(Math.Abs(f.Z), threshold) })
            .Where(a => a.Low > 0 || a.High < 0)
            .OrderBy(a => a.PValue)
            .ToList();
        var detectable = fits
            .Where(f => !found.Any(a => a.Outcome == f.Outcome.Key && a.Predictor == f.Predictor.Key))
            .Where(f => !double.IsNaN(DetectableSlope(f, falseDiscoveryRate / fits.Count)))
            .Select(f => new DetectableEffect(f.Outcome.Key, f.Predictor.Key, Math.Round(DetectableSlope(f, falseDiscoveryRate / fits.Count) * f.Predictor.Step, 4)))
            .ToList();
        return new EngineResult(found, fits.Count, mostDays, detectable);
    }

    /// <summary>Two engine runs as one: what each found and tested.</summary>
    public static EngineResult Combine(EngineResult a, EngineResult b) => new(
        a.Associations.Concat(b.Associations).OrderBy(x => x.PValue).ToList(), a.Tested + b.Tested, Math.Max(a.MostDays, b.MostDays),
        a.Detectable is null && b.Detectable is null ? null : (IReadOnlyList<DetectableEffect>)[.. a.Detectable ?? [], .. b.Detectable ?? []]);

    /// <summary>
    /// The smallest slope that is found with <see cref="Power"/>. With k = z(1 − α/2) + z(power) it is k × noise / Sxx, where
    /// the noise of the score test grows with the effect itself: noise² = noise₀² + slope² × spread², so
    /// slope = k × noise₀ / √(Sxx² − k² × spread²). α is the strictest Benjamini–Hochberg threshold (rate / tested), so
    /// this is on the careful side. NaN when the data is so thin that no effect could be found.
    /// </summary>
    internal static double DetectableSlope(Fit fit, double alpha)
    {
        var k = NormalQuantile(1 - alpha / 2) + NormalQuantile(Power);
        var sxx = fit.Days.Sum(d => d.Sxx);
        var room = sxx * sxx - k * k * fit.Spread * fit.Spread;
        return room <= Tiny ? double.NaN : k * fit.Noise / Math.Sqrt(room);
    }

    /// <summary>
    /// How many times too big an effect that passed probably is (Gelman and Carlin 2014, type M error): only those that came out
    /// far enough from zero are shown, so one that only just passed was more often lucky. The real size δ (in standard errors)
    /// is the one whose results that pass average what was seen: δ + φ(c − δ) / (1 − Φ(c − δ)) = z, with c the threshold
    /// Benjamini–Hochberg applied (Zhong and Prentice 2008). Null under <see cref="TooBig"/> times, at most <see cref="MuchTooBig"/>.
    /// </summary>
    /// <param name="z">The effect in standard errors of the score test, without its sign.</param>
    /// <param name="threshold">The z it had to pass.</param>
    public static double? Exaggeration(double z, double threshold)
    {
        double Passing(double delta) => delta + InverseMills(threshold - delta);
        double real;
        if (Passing(0) >= z) real = 0;
        else
        {
            var (low, high) = (0d, z);
            for (var i = 0; i < 60; i++)
            {
                var mid = (low + high) / 2;
                if (Passing(mid) < z) low = mid; else high = mid;
            }
            real = (low + high) / 2;
        }
        var times = real * MuchTooBig <= z ? MuchTooBig : z / real;
        return times < TooBig ? null : Math.Round(times, 1);
    }

    /// <summary>φ(x) / (1 − Φ(x)): how far past x a normal value that is past it lies on average, plus x.</summary>
    private static double InverseMills(double x)
    {
        // Far in the tail a continued fraction (Laplace), as the tail itself gets too small for the approximation below.
        if (x >= 3)
        {
            var fraction = x;
            for (var k = 40; k >= 1; k--) fraction = x + k / fraction;
            return fraction;
        }
        var density = Math.Exp(-x * x / 2) / Math.Sqrt(2 * Math.PI);
        var above = x >= 0 ? TwoSidedP(x) / 2 : 1 - TwoSidedP(-x) / 2;
        return density / above;
    }

    /// <summary>Inverse of the normal distribution (Acklam's approximation, relative error 1e-9).</summary>
    public static double NormalQuantile(double p)
    {
        double[] a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
        double[] b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
        double[] c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
        double[] d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
        const double low = 0.02425;
        if (p < low)
        {
            var q = Math.Sqrt(-2 * Math.Log(p));
            return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
        }
        if (p > 1 - low) return -NormalQuantile(1 - p);
        var r = p - 0.5;
        var t = r * r;
        return (((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * r / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1);
    }

    /// <summary>
    /// The insights of this week that passed last week too, in the same direction. A fluke often passes only once; with the
    /// numbers of this week.
    /// </summary>
    public static EngineResult Confirmed(EngineResult thisWeek, EngineResult lastWeek) => InARow([thisWeek, lastWeek]);

    /// <summary>
    /// The insights of the newest week that passed at least <see cref="EarlyWeeks"/> weeks in a row in the same direction,
    /// each with how many (<see cref="Association.Weeks"/>, at most the weeks given). With the numbers of the newest week.
    /// </summary>
    /// <param name="weeks">The newest first, one week apart.</param>
    public static EngineResult InARow(IReadOnlyList<EngineResult> weeks) => weeks[0] with
    {
        Associations = [.. Runs(weeks).Where(a => a.Weeks >= EarlyWeeks)],
    };

    /// <summary>Whether a week further back could still make one of the newest week's runs of weeks longer.</summary>
    public static bool StillInARow(IReadOnlyList<EngineResult> weeks) => weeks.Count < SteadyWeeks && Runs(weeks).Any(a => a.Weeks == weeks.Count);

    private static IEnumerable<Association> Runs(IReadOnlyList<EngineResult> weeks) => weeks[0].Associations
        .Select(a => a with
        {
            Weeks = weeks.TakeWhile(w => w.Associations.Any(b =>
            b.Outcome == a.Outcome && b.Predictor == a.Predictor && Math.Sign(b.Effect) == Math.Sign(a.Effect))).Count()
        });

    /// <param name="X">The predictor's value that day, as measured.</param>
    /// <param name="Sxx">Sum of squares of the detrended predictor.</param>
    /// <param name="Sxy">Sum of products of the detrended predictor and performance.</param>
    /// <param name="Off">The detrended predictor, the mean of the day's lifts.</param>
    /// <param name="Y">The detrended performance, the mean of the day's lifts.</param>
    internal sealed record Day(DateOnly Date, double X, double Sxx, double Sxy, int Lifts, double Off, double Y);

    /// <param name="Points">Observations (a day has one per lift).</param>
    /// <param name="TrendParameters">What the trends used up of them.</param>
    internal sealed record Used(int Points, double TrendParameters, double Syy);

    /// <param name="Z">The score test's statistic: the effect in its standard errors.</param>
    internal sealed record Fit(Outcome Outcome, Predictor Predictor, List<Day> Days, Used Used, double Slope, double Z, double PValue, double Inflation, double Noise, double Spread);

    /// <summary>One observation after the trends: a lift on a day.</summary>
    /// <param name="Leverage">What it used up of its own trend.</param>
    private sealed record Point(DateOnly Date, double X, double Y, double Z, double Leverage);

    private static List<Day> Residuals(Outcome outcome, Predictor predictor, Predictor? adjustment, bool weekdays, out Used used)
    {
        // Without the load on nearly every day there is nothing to adjust for, and nothing is thrown away for it.
        var pairDays = outcome.Series.SelectMany(s => s.LnByDay.Keys).Distinct().Where(predictor.ByDay.ContainsKey).ToList();
        var withLoad = adjustment is null ? 0 : pairDays.Count(adjustment.ByDay.ContainsKey);
        var adjust = adjustment is not null && adjustment.Key != predictor.Key && withLoad >= MinDays && withLoad >= LoadCoverage * pairDays.Count;

        double parameters = 0;
        List<Point> points = [];
        foreach (var series in outcome.Series)
        {
            var dates = series.LnByDay.Keys.Where(d => predictor.ByDay.ContainsKey(d) && (!adjust || adjustment!.ByDay.ContainsKey(d))).Order().ToArray();
            if (dates.Length < 3) continue;
            var x = Detrend(dates, predictor.ByDay, out var leverage);
            var y = Detrend(dates, series.LnByDay, out _);
            var z = adjust ? Detrend(dates, adjustment!.ByDay, out _) : new double[dates.Length];
            for (var i = 0; i < dates.Length; i++)
                if (leverage[i] <= MaxLeverage) points.Add(new Point(dates[i], x[i], y[i], z[i], leverage[i]));
        }
        if (weekdays) points = WithoutWeekdays(points, ref parameters);
        parameters += points.Sum(p => p.Leverage);

        if (adjust && points.Sum(p => p.Z * p.Z) is var szz && szz > Tiny)
        {
            // Frisch–Waugh–Lovell: what is left of both after the part that goes along with the load, so that the score test,
            // the bootstrap and the gates stay as they are, with one parameter more used up.
            var (bx, by) = (points.Sum(p => p.X * p.Z) / szz, points.Sum(p => p.Y * p.Z) / szz);
            points = [.. points.Select(p => p with { X = p.X - bx * p.Z, Y = p.Y - by * p.Z })];
            parameters += 1;
        }

        var days = new SortedDictionary<DateOnly, Day>();
        foreach (var p in points)
        {
            var day = days.GetValueOrDefault(p.Date, new Day(p.Date, predictor.ByDay[p.Date], 0, 0, 0, 0, 0));
            var lifts = day.Lifts + 1;
            days[p.Date] = day with
            {
                Sxx = day.Sxx + p.X * p.X,
                Sxy = day.Sxy + p.X * p.Y,
                Lifts = lifts,
                Off = day.Off + (p.X - day.Off) / lifts,
                Y = day.Y + (p.Y - day.Y) / lifts,
            };
        }
        used = new Used(points.Count, parameters, points.Sum(p => p.Y * p.Y));
        return [.. days.Values];
    }

    /// <summary>
    /// Takes the weekend's own mean and the weekdays' out of the detrended predictor, performance and load. A heavy
    /// Saturday and a long Friday night's sleep go together without either having to do with the other; taken out, only
    /// the differences between one weekend and another are left. Weekend or not, rather than each of the seven days, and
    /// once for the outcome rather than per lift: every group costs a parameter, and seven of them lost a quarter of the
    /// real effects found in 40 training days (weekend or not: a twentieth). A group with one point is dropped.
    /// </summary>
    private static List<Point> WithoutWeekdays(List<Point> points, ref double parameters)
    {
        var groups = points.GroupBy(p => p.Date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday).Where(g => g.Count() >= 2).ToList();
        parameters += Math.Max(0, groups.Count - 1);
        return [.. groups.SelectMany(g =>
        {
            var (x, y, z) = (g.Average(p => p.X), g.Average(p => p.Y), g.Average(p => p.Z));
            return g.Select(p => p with { X = p.X - x, Y = p.Y - y, Z = p.Z - z });
        })];
    }

    /// <summary>Each value minus a local line through the values around it (tricube weights).</summary>
    /// <param name="leverage">How much each value counts towards its own trend, 0 to 1.</param>
    private static double[] Detrend(DateOnly[] dates, IReadOnlyDictionary<DateOnly, double> values, out double[] leverage)
    {
        var residuals = new double[dates.Length];
        leverage = new double[dates.Length];
        var first = 0;
        for (var i = 0; i < dates.Length; i++)
        {
            var at = dates[i].DayNumber;
            while (dates[first].DayNumber <= at - TrendDays) first++;
            double w = 0, wt = 0, wtt = 0, wv = 0, wtv = 0;
            for (var j = first; j < dates.Length && dates[j].DayNumber < at + TrendDays; j++)
            {
                double t = dates[j].DayNumber - at;
                var weight = Cube(1 - Cube(Math.Abs(t) / TrendDays));
                var v = values[dates[j]];
                w += weight;
                wt += weight * t;
                wtt += weight * t * t;
                wv += weight * v;
                wtv += weight * t * v;
            }
            var spread = w * wtt - wt * wt;
            // Its own weight is 1 and its own t is 0, so the first line coefficient is the trend here.
            var (trend, own) = spread > Tiny ? ((wtt * wv - wt * wtv) / spread, wtt / spread) : (wv / w, 1 / w);
            residuals[i] = values[dates[i]] - trend;
            leverage[i] = own;
        }
        return residuals;
    }

    private static Fit? Regress(Outcome outcome, Predictor predictor, List<Day> days, Used used)
    {
        if (days.Count < MinDays) return null;
        if (predictor.Kind == PredictorKind.Grouped)
        {
            var inGroup = days.Count(d => d.X > 0.5);
            if (inGroup < MinGroupDays || days.Count - inGroup < MinGroupDays) return null;
        }
        var sxx = days.Sum(d => d.Sxx);
        var free = used.Points - used.TrendParameters - 1;
        if (sxx <= Tiny || free < 1) return null;

        // The trends were fitted to the same points, which makes what's left look tidier than it is.
        var inflation = Math.Sqrt(used.Points / free);
        var slope = days.Sum(d => d.Sxy) / sxx;
        // A score test: the noise is estimated as if there were no effect. The usual standard error, estimated around the
        // effect, is too small with this few days and let through a fluke for 1 in 8 people instead of 1 in 10.
        var noise = Math.Sqrt(LongRunVariance([.. days.Select(d => d.Sxy)])) * inflation;
        if (noise <= Tiny) return null;
        // Without the effect: what is left of each day's score once the slope is taken out of it, and how much the effect itself
        // adds to the noise of a score test (the main term is not centred), per unit of slope. Both are for the detectable effect.
        var noiseWithoutEffect = Math.Sqrt(LongRunVariance([.. days.Select(d => d.Sxy - slope * d.Sxx)])) * inflation;
        var spread = Math.Sqrt(days.Sum(d => d.Sxx * d.Sxx)) * inflation;
        var z = slope * sxx / noise;
        return new Fit(outcome, predictor, days, used, slope, z, TwoSidedP(z), inflation, noiseWithoutEffect, spread);
    }

    /// <summary>
    /// The variance of the sum of the scores, days clustered. Neighbouring training days resemble each other (a rough
    /// week), so it also counts those (Newey and West 1987), and never less than without.
    /// </summary>
    private static double LongRunVariance(double[] scores)
    {
        var mean = scores.Average();
        var lags = BlockLength(scores.Length);
        double neighbours = 0;
        for (var lag = 1; lag < lags; lag++)
        {
            double cross = 0;
            for (var i = lag; i < scores.Length; i++) cross += (scores[i] - mean) * (scores[i - lag] - mean);
            neighbours += 2 * (1 - (double)lag / lags) * cross;
        }
        return scores.Sum(s => s * s) + Math.Max(0, neighbours);
    }

    private static int BlockLength(int days) => (int)Math.Ceiling(Math.Cbrt(days));

    /// <summary>
    /// The pairs that stay significant after accounting for how many were tried (Benjamini and Hochberg 1995), and the z they
    /// had to pass: that of the highest p-value let through.
    /// </summary>
    private static (IEnumerable<Fit> Fits, double Threshold) Discoveries(List<Fit> fits, double rate)
    {
        var sorted = fits.OrderBy(f => f.PValue).ToList();
        var last = sorted.FindLastIndex(f => f.PValue <= rate * (sorted.IndexOf(f) + 1) / sorted.Count);
        var alpha = rate * Math.Max(last + 1, 1) / Math.Max(sorted.Count, 1);
        return (sorted.Take(last + 1), NormalQuantile(1 - alpha / 2));
    }

    /// <summary>
    /// The effect is bigger than the smallest worthwhile change. A slope counts over two SDs of the predictor, the
    /// difference between a typically low and a typically high day (Hopkins et al. 2009).
    /// </summary>
    private static bool Worthwhile(Fit fit)
    {
        var mean = fit.Days.Average(d => d.X);
        var contrast = fit.Predictor.Kind == PredictorKind.Grouped
            ? 1
            : 2 * Math.Sqrt(fit.Days.Sum(d => (d.X - mean) * (d.X - mean)) / (fit.Days.Count - 1));
        var sd = Math.Sqrt(fit.Used.Syy / (fit.Used.Points - fit.Used.TrendParameters));
        return Math.Abs(fit.Slope) * contrast > SwcFactor * sd;
    }

    /// <summary>90% bootstrap interval of the slope, resampling runs of consecutive training days.</summary>
    private static (double Low, double High) Interval(Fit fit)
    {
        var random = new Random(Seed);
        var (days, n, length) = (fit.Days, fit.Days.Count, BlockLength(fit.Days.Count));
        var slopes = new double[Resamples];
        for (var r = 0; r < Resamples; r++)
        {
            double sxx = 0, sxy = 0;
            for (var taken = 0; taken < n;)
            {
                var start = random.Next(n);
                for (var k = 0; k < length && taken < n; k++, taken++)
                {
                    var day = days[(start + k) % n];
                    sxx += day.Sxx;
                    sxy += day.Sxy;
                }
            }
            slopes[r] = sxx > Tiny ? sxy / sxx : fit.Slope;
        }
        Array.Sort(slopes);
        // With this few runs of days to draw from, a plain bootstrap interval is too narrow: widen it as Student's t does.
        var free = (double)n / length - 1;
        const double z = 1.645;
        var widen = fit.Inflation * Math.Sqrt((free + 1) / free) * (1 + (z * z + 1) / (4 * free));
        double Bound(double share) => fit.Slope + (slopes[(int)(share * (Resamples - 1))] - fit.Slope) * widen;
        return (Bound(0.05), Bound(0.95));
    }

    private static Association ToAssociation(Fit fit, (double Low, double High) interval)
    {
        var step = fit.Predictor.Step;
        return new Association(fit.Outcome.Key, fit.Predictor.Key, fit.Slope * step, interval.Low * step, interval.High * step, fit.Days.Count,
            fit.Predictor.Kind == PredictorKind.Grouped ? fit.Days.Count(d => d.X > 0.5) : null, fit.Days[0].Date, fit.Days[^1].Date, fit.PValue,
            [.. fit.Days.Select(d => new AssociationPoint(d.Date, fit.Predictor.Kind == PredictorKind.Grouped ? d.X : d.Off, d.Y))]);
    }

    /// <summary>Of the normal distribution (Abramowitz and Stegun 7.1.26).</summary>
    private static double TwoSidedP(double z)
    {
        var x = Math.Abs(z) / Math.Sqrt(2);
        var u = 1 / (1 + 0.3275911 * x);
        return u * (0.254829592 + u * (-0.284496736 + u * (1.421413741 + u * (-1.453152027 + u * 1.061405429)))) * Math.Exp(-x * x);
    }

    private static double Cube(double v) => v * v * v;
}
