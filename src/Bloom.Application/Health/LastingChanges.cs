namespace Bloom.Application.Health;

/// <summary>A level that moved and stayed: its first day, and the days on both sides it was judged on.</summary>
/// <param name="Before">First day of the stretch before (inclusive).</param>
/// <param name="Since">The first day on the new level.</param>
/// <param name="Until">Last day of the stretch after (inclusive).</param>
public readonly record struct LevelShift(DateOnly Before, DateOnly Since, DateOnly Until);

/// <summary>
/// Lasting changes (#397): when a daily number moved to another level and stayed there. Every day is tried as the first of
/// the new level, with up to 60 days on each side. Pure, so the false-alarm rate on /methods is measured on simulated
/// series (LastingChangesTests); touch no threshold without looking at those.
/// </summary>
public static class LastingChanges
{
    public const int WindowDays = 60;
    /// <summary>Readings needed on each side: with 10 after, a holiday of ten days was a new normal.</summary>
    public const int MinReadings = 14;
    /// <summary>With fewer on a side a day isn't even compared.</summary>
    private const int FewestReadings = 3;
    /// <summary>Two changes closer than this are one: the clearest day counts.</summary>
    public const int ApartDays = 30;

    /// <summary>The difference between the levels in day-to-day SDs.</summary>
    private const double MinSds = 1;
    /// <summary>The difference in standard errors, wider when a day resembles the one before it. High, because sixty days are tried.</summary>
    private const double MinScore = 5;
    /// <summary>The same once a straight line may run through both sides: what is left of a slow drift isn't a jump.</summary>
    private const double MinJumpScore = 3;
    /// <summary>The later half of the days after must have kept this share of the earlier half's difference.</summary>
    private const double Kept = 0.6;

    /// <param name="readings">One source, at most one a day, without the days that shouldn't count, oldest first.</param>
    /// <param name="smallest">A smaller difference is never worth a mark, however steady the numbers.</param>
    /// <param name="from">Days before this one aren't tried, only used as what came before.</param>
    public static IReadOnlyList<LevelShift> Find(IReadOnlyList<Reading> readings, double smallest, DateOnly from)
    {
        var tried = new List<(LevelShift Shift, double Score, bool Passes)>();
        for (int i = 1, low = 0, high = 0; i < readings.Count; i++)
        {
            var since = readings[i].Date;
            while (readings[low].Date < since.AddDays(-WindowDays)) low++;
            while (high < readings.Count && readings[high].Date < since.AddDays(WindowDays)) high++;
            if (since >= from && Judge(readings, low, i, high, smallest) is { } judged)
                tried.Add((new LevelShift(readings[low].Date, since, readings[high - 1].Date), judged.Score, judged.Passes));
        }
        // The day with the clearest jump wins, also when it doesn't pass itself: with ten days of a spell so far, the day it began has
        // too few days after it, and a few days earlier would only seem to have enough.
        return [.. tried
            .Where(p => p.Passes && !tried.Any(o => Math.Abs(o.Shift.Since.DayNumber - p.Shift.Since.DayNumber) < (o.Passes ? ApartDays : MinReadings)
                && (o.Score > p.Score || (o.Score == p.Score && o.Shift.Since < p.Shift.Since))))
            .Select(p => p.Shift)];
    }

    /// <summary>How clear the jump on day <paramref name="at"/> is, and whether it's a lasting change. The jump finds the day better than the difference between the levels does.</summary>
    private static (double Score, bool Passes)? Judge(IReadOnlyList<Reading> all, int low, int at, int high, double smallest)
    {
        int before = at - low, after = high - at, n = before + after;
        if (before < FewestReadings || after < FewestReadings) return null;

        double meanBefore = Mean(all, low, at), meanAfter = Mean(all, at, high), step = meanAfter - meanBefore;
        if (step == 0) return null;

        // Around the two levels: the spread, and how much a day resembles the one before it.
        double rss = 0, neighbours = 0, last = 0;
        double t0 = all[low].Date.DayNumber, st = 0, stt = 0, sy = 0, sty = 0, syy = 0, stAfter = 0, syAfter = 0;
        for (var i = low; i < high; i++)
        {
            double y = all[i].Value - meanBefore, t = all[i].Date.DayNumber - t0;
            var off = i < at ? y : y - step;
            rss += off * off;
            if (i > low && i != at && all[i].Date.DayNumber - all[i - 1].Date.DayNumber == 1) neighbours += last * off;
            last = off;
            st += t; stt += t * t; sy += y; sty += t * y; syy += y * y;
            if (i >= at) { stAfter += t; syAfter += y; }
        }
        // Whole beats per minute can have hardly any spread, and then any change at all would be clear.
        double SpreadOf(double sum, int parameters) => Math.Max(Math.Sqrt(Math.Max(0, sum) / (n - parameters)), smallest / 2);
        var sd = SpreadOf(rss, 2);
        // A correlation from few days comes out too low; + 3/n puts that right.
        var r = Math.Clamp(rss > 0 ? neighbours / rss + 3.0 / n : 0, 0, 0.8);
        var wider = (1 + r) / (1 - r);
        var score = Math.Abs(step) / (sd * Math.Sqrt((1.0 / before + 1.0 / after) * wider));

        // The jump next to a line through both sides (Frisch-Waugh-Lovell: jump and values without their own line).
        double sxx = stt - st * st / n, sxy = sty - st * sy / n;
        double stepOnLine = stAfter - st * after / n;
        var left = (double)before * after / n - stepOnLine * stepOnLine / sxx;
        var jump = (syAfter - sy * after / n - stepOnLine * sxy / sxx) / left;
        var around = syy - sy * sy / n - sxy * sxy / sxx - jump * jump * left;
        var jumpScore = Math.Sign(step) * jump / (SpreadOf(around, 3) * Math.Sqrt(wider / left));

        // It has to still be there: a spell that has passed is no new level.
        double early = Mean(all, at, at + after / 2) - meanBefore, late = Mean(all, at + after / 2, high) - meanBefore;
        var stayed = Math.Sign(step) * late >= Kept * Math.Sign(step) * early;
        return (jumpScore, stayed && before >= MinReadings && after >= MinReadings
            && Math.Abs(step) >= Math.Max(smallest, MinSds * sd) && score >= MinScore && jumpScore >= MinJumpScore);
    }

    private static double Mean(IReadOnlyList<Reading> all, int from, int to)
    {
        double sum = 0;
        for (var i = from; i < to; i++) sum += all[i].Value;
        return sum / (to - from);
    }
}
