using Bloom.Application.Body;
using Bloom.Application.Injuries;
using Bloom.Application.Predictions;
using Bloom.Application.SickDays;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;

namespace Bloom.Application.Goals;

/// <param name="Value">What was measured that day, or the total of the week or month starting that day.</param>
/// <param name="Trend">The smoothed line through the measurements; null for totals.</param>
public sealed record GoalPointData(DateOnly Date, double Value, double? Trend);

/// <param name="Current">Where they are now; null without data.</param>
/// <param name="Done">How far along, 0 to 1.</param>
/// <param name="ReachedOn">The first day the target was met between the start and the deadline.</param>
/// <param name="RatePerWeek">How fast the trend moves; null when there's too little recent data, and for totals.</param>
/// <param name="ProjectedOn">When it's reached if the trend goes on; null when it's reached, moving away, too early to say, or Predictions are switched off.</param>
/// <param name="Eta">For a lift: the range of days it's likely reached in; null when it's reached, too early to say, or Predictions are switched off.</param>
/// <param name="PeriodsDone">Weeks or months in a row so far.</param>
public sealed record GoalProgressData(
    double? Current, double Done, DateOnly? ReachedOn, double? RatePerWeek, DateOnly? ProjectedOn, int? PeriodsDone, IReadOnlyList<GoalPointData> Points,
    GoalEtaData? Eta = null);

/// <param name="Outlook">"OnTrend" (From, maybe To), "Later" (more than 12 weeks away) or "NotOnTrend" (flat or falling).</param>
/// <param name="From">The earliest likely day.</param>
/// <param name="To">The latest likely day; null when it may take more than 12 weeks.</param>
public sealed record GoalEtaData(string Outlook, DateOnly? From, DateOnly? To);

/// <summary>Works out a goal's progress from the logged data. Pure.</summary>
public static class GoalMath
{
    /// <summary>A projection further away than this says more about noise than about the goal.</summary>
    public const int MaxProjectionDays = 730;
    /// <summary>How much of the time before the goal the chart shows.</summary>
    public const int ChartLeadDays = 56;
    public const int ChartPeriods = 12;
    /// <summary>A goal per week or month is projected from the average of this many whole ones.</summary>
    public const int TypicalPeriods = 4;

    /// <param name="WindowDays">How far back the rate looks.</param>
    private sealed record TrendRule(int WindowDays, int MinEntries, int MinDays, double Alpha);

    private static TrendRule Rule(GoalKind kind) => kind switch
    {
        GoalKind.BodyWeight => new(28, WeightTrend.RateMinEntries, WeightTrend.RateMinDays, WeightTrend.Alpha),
        // Sparser and noisier, as in bodyMath.ts.
        GoalKind.BodyFat => new(90, 4, 28, 0.05),
        _ => new(120, 4, 21, WeightTrend.Alpha),
    };

    /// <param name="sick">A week or month with a sick day that misses its target neither breaks the streak nor adds to it (#395).</param>
    /// <param name="injured">A lift on a day it was to be avoided is left out of where it's heading, not of what was reached (#396).</param>
    public static GoalProgressData Of(Goal goal, IReadOnlyList<GoalPoint> points, DateOnly today, bool predictions = true, SickDaySet? sick = null, InjurySet? injured = null)
    {
        var progress = goal.Target.IsPeriodic ? Periodic(goal, points, today, sick ?? SickDaySet.None) : Measured(goal, points, today);
        if (!predictions) return progress with { ProjectedOn = null };
        if (goal.Target.Kind != GoalKind.Lift) return progress;
        var trained = injured is null || goal.Target.ExerciseId is not { } lift ? points : [.. points.Where(p => !injured.Affects(lift.Value, p.Date))];
        return WithEta(progress, (double)goal.Target.Value, trained, today);
    }

    /// <summary>A lift's date comes from the same projection as its chart in Insights, so never more than 12 weeks ahead.</summary>
    private static GoalProgressData WithEta(GoalProgressData progress, double target, IReadOnlyList<GoalPoint> points, DateOnly today)
    {
        progress = progress with { ProjectedOn = null };
        if (progress.ReachedOn is not null || TrendProjection.Fit([.. points.Select(p => new TrendPoint(p.Date, p.Value))], today) is not { } line) return progress;
        if (!line.Rising) return progress with { Eta = new GoalEtaData("NotOnTrend", null, null) };

        DateOnly? First(Func<DateOnly, double> value) => Enumerable.Range(0, TrendProjection.HorizonDays + 1)
            .Select(i => today.AddDays(i)).Where(d => value(d) >= target).Select(d => (DateOnly?)d).FirstOrDefault();
        return First(d => line.At(d) + line.TrendMargin(d)) is not { } from
            ? progress with { Eta = new GoalEtaData("Later", null, null) }
            : progress with { ProjectedOn = First(line.At), Eta = new GoalEtaData("OnTrend", from, First(d => line.At(d) - line.TrendMargin(d))) };
    }

    private static GoalProgressData Measured(Goal goal, IReadOnlyList<GoalPoint> points, DateOnly today)
    {
        var target = (double)goal.Target.Value;
        var start = (double?)goal.StartValue;
        bool Met(double v) => goal.IsMetBy((decimal)v);

        var counting = points.Where(p => p.Date >= goal.StartDate).ToList();
        DateOnly? reachedOn = counting.Where(p => !(p.Date > goal.Deadline) && Met(p.Value)).Select(p => (DateOnly?)p.Date).FirstOrDefault();

        // Body weight goes up and down, so the latest reading counts; a lift or a time is as good as its best.
        double? current = goal.Target.IsBody
            ? (points.Count > 0 ? points[^1].Value : start)
            : Best(counting.Select(p => p.Value).Concat(start is { } s0 ? [s0] : []), goal.LowerIsBetter);

        double done = 0;
        if (reachedOn is not null) done = 1;
        else if (current is { } c)
            done = start is { } s && s != target ? (c - s) / (target - s) : goal.LowerIsBetter ? target / c : c / target;
        done = Math.Clamp(done, 0, 1);

        var rule = Rule(goal.Target.Kind);
        var weighIns = points.Select(p => new WeighIn(WeighIn.DayIndex(p.Date), p.Value)).ToList();
        var trend = WeightTrend.Trend(weighIns, rule.Alpha);
        var recent = weighIns.Where(w => w.Day > today.DayNumber - rule.WindowDays).ToList();
        var rate = WeightTrend.WeeklyRate(recent, rule.MinEntries, rule.MinDays)?.KgPerWeek;

        DateOnly? projected = null;
        var from = goal.Target.IsBody && trend.Count > 0 ? WeightTrend.Current(weighIns, rate, rule.Alpha) : current;
        if (reachedOn is null && rate is { } r && from is { } f)
            projected = Met(f) ? today : Project(points[^1].Date, (target - f) / (r / 7), today);

        var chartFrom = goal.StartDate.AddDays(-ChartLeadDays);
        var chart = points.Select((p, i) => new GoalPointData(p.Date, Round(p.Value), Round(trend[i]))).Where(p => p.Date >= chartFrom).ToList();
        return new GoalProgressData(current is { } now ? Round(now) : null, done, reachedOn, rate is { } perWeek ? Round(perWeek) : null, projected, null, chart);
    }

    private static double? Best(IEnumerable<double> values, bool lowest) =>
        values.Select(v => (double?)v).DefaultIfEmpty().Aggregate((a, b) => a is null || (lowest ? b < a : b > a) ? b : a);

    private static DateOnly? Project(DateOnly from, double days, DateOnly today)
    {
        // Moving away (negative), not moving (infinite), or too far off to mean anything.
        if (!(days > 0 && days <= MaxProjectionDays)) return null;
        var on = from.AddDays((int)Math.Ceiling(days));
        return on < today ? today : on;
    }

    private static GoalProgressData Periodic(Goal goal, IReadOnlyList<GoalPoint> points, DateOnly today, SickDaySet sick)
    {
        var kind = goal.Target.Kind;
        var target = (double)goal.Target.Value;
        var needed = goal.Target.Periods ?? 1;
        var last = goal.Deadline is { } deadline && deadline < today ? deadline : today;
        var current = PeriodOf(kind, today);

        DateOnly? reachedOn = null;
        var streak = 0;
        var nowMet = false;
        // The week or month the goal starts in counts whole.
        for (var period = PeriodOf(kind, goal.StartDate); period <= last && reachedOn is null; period = After(kind, period))
        {
            var next = After(kind, period);
            var metOn = MetOn(points, period, next, last, target);
            if (metOn is { } on)
            {
                streak++;
                nowMet = period == current;
                if (streak == needed) reachedOn = on < goal.StartDate ? goal.StartDate : on;
            }
            else if (next <= today && !sick.Touches(period, next.AddDays(-1))) streak = 0;
        }

        var totals = new List<GoalPointData>();
        var chartPeriod = current;
        for (var i = 0; i < ChartPeriods; i++, chartPeriod = Before(kind, chartPeriod))
            totals.Insert(0, new GoalPointData(chartPeriod, Round(Total(points, chartPeriod, After(kind, chartPeriod))), null));
        var total = totals[^1].Value;

        var done = reachedOn is not null ? 1 : (streak + (nowMet ? 0 : Math.Min(1, total / target))) / needed;

        DateOnly? projected = null;
        // A period cut short by being sick says nothing about a typical one.
        var typical = totals.SkipLast(1).Where(t => t.Value >= target || !sick.Touches(t.Date, After(kind, t.Date).AddDays(-1))).TakeLast(TypicalPeriods).ToList();
        if (reachedOn is null && typical.Count > 0 && typical.Average(t => t.Value) >= target)
        {
            var end = nowMet ? After(kind, current) : current;
            for (var i = streak; i < needed; i++) end = After(kind, end);
            projected = end.AddDays(-1);
        }
        return new GoalProgressData(total, Math.Clamp(done, 0, 1), reachedOn, null, projected, reachedOn is not null ? needed : streak, totals);
    }

    private static DateOnly? MetOn(IReadOnlyList<GoalPoint> points, DateOnly from, DateOnly before, DateOnly last, double target)
    {
        var total = 0d;
        foreach (var p in points)
        {
            if (p.Date < from || p.Date >= before || p.Date > last) continue;
            total += p.Value;
            // Ten runs of 0.1 km are a kilometre, whatever floating point thinks.
            if (total >= target - 1e-6) return p.Date;
        }
        return null;
    }

    private static double Total(IReadOnlyList<GoalPoint> points, DateOnly from, DateOnly before) =>
        points.Where(p => p.Date >= from && p.Date < before).Sum(p => p.Value);

    /// <summary>The Monday or the first of the month.</summary>
    private static DateOnly PeriodOf(GoalKind kind, DateOnly date) => kind == GoalKind.Frequency
        ? date.AddDays(-(((int)date.DayOfWeek + 6) % 7))
        : new DateOnly(date.Year, date.Month, 1);

    private static DateOnly After(GoalKind kind, DateOnly period) => kind == GoalKind.Frequency ? period.AddDays(7) : period.AddMonths(1);
    private static DateOnly Before(GoalKind kind, DateOnly period) => kind == GoalKind.Frequency ? period.AddDays(-7) : period.AddMonths(-1);

    private static double Round(double v) => Math.Round(v, 2, MidpointRounding.AwayFromZero);
}
