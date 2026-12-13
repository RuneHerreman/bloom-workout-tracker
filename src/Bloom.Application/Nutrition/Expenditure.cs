using Bloom.Application.Body;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>A day's intake, for the estimate: only days marked complete count.</summary>
public readonly record struct IntakeDay(DateOnly Date, double Kcal, bool Complete);

/// <summary>A day's estimate, with why it isn't using your data yet (null once it is).</summary>
public sealed record DailyExpenditure(DateOnly Date, double Kcal, EstimateQuality Quality, string? Reason);

/// <summary>What the formula estimate needs: the same inputs as the macro calculator.</summary>
public sealed record FormulaInputs(double WeightKg, double HeightCm, int Age, Sex? Sex, double? BodyFatPct, double SessionsPerWeek);

/// <summary>
/// The adaptive expenditure estimate (#110). Pure maths, no I/O.
/// <list type="number">
/// <item>Start from the formula: resting energy × activity factor, the same numbers as the macro calculator
/// (<c>frontend/bloom/src/utils/bodyMath.ts</c>). Or from another app's estimate (#127): an imported value for the first
/// day, or the latest at most <see cref="ImportedMaxAgeDays"/> days before it.</item>
/// <item>Each day, over the last <see cref="WindowDays"/> days: data estimate = average intake of complete days − weight
/// change × <see cref="KcalPerKg"/> per day. The change is the least-squares slope through the window's weigh-ins, each
/// first pulled to within <see cref="OutlierKg"/> of the weight trend (<see cref="WeightTrend"/>), so a single odd
/// reading barely counts.</item>
/// <item>Move <see cref="DailyBlend"/> of the way toward it, scaled by how full the window is (complete days,
/// weigh-ins): slow with little data, following the data with plenty.</item>
/// <item>Never more than <see cref="MaxDailyChange"/> kcal in a day.</item>
/// <item>Under <see cref="MinCompleteDays"/> complete days or <see cref="MinWeighIns"/> weigh-ins in the window it holds
/// still (on its starting point until there has been enough data) and says why.</item>
/// </list>
/// </summary>
public static class Expenditure
{
    public const int WindowDays = 21;
    public const int MinCompleteDays = 7;
    public const int MinWeighIns = 6;
    /// <summary>The weigh-ins in the window have to span at least this many days for a slope.</summary>
    public const int MinWeighInSpanDays = 7;
    public const double KcalPerKg = 7700;
    public const double OutlierKg = 1.0;
    public const double DailyBlend = 0.2;
    public const double MaxDailyChange = 50;
    /// <summary>History older than this isn't worked out (the estimate follows recent data anyway).</summary>
    public const int MaxHistoryDays = 730;

    /// <summary>An imported estimate this many days before the first day still counts as where to start.</summary>
    public const int ImportedMaxAgeDays = 14;

    public const string NeedsLogging = "needs a week of logging";
    public const string NeedsWeighIns = "needs more weigh-ins";

    /// <summary>
    /// Resting energy (Katch-McArdle with a body fat reading, Mifflin-St Jeor otherwise) × the activity factor for your
    /// training sessions per week. Without sex or body fat, Mifflin-St Jeor's two constants are averaged.
    /// </summary>
    public static double Formula(FormulaInputs i) => Bmr(i) * ActivityFactor(i.SessionsPerWeek);

    /// <summary>Resting energy: Katch-McArdle with a body fat reading, Mifflin-St Jeor otherwise.</summary>
    public static double Bmr(FormulaInputs i) => i.BodyFatPct is > 0 and var bf
        ? 370 + 21.6 * i.WeightKg * (1 - bf / 100)
        : 10 * i.WeightKg + 6.25 * i.HeightCm - 5 * i.Age + i.Sex switch { Sex.Male => 5, Sex.Female => -161, _ => -78 };

    /// <summary>Same thresholds as <c>activityFromSessions</c> in bodyMath.ts.</summary>
    public static double ActivityFactor(double sessionsPerWeek) => sessionsPerWeek switch
    {
        < 0.5 => 1.2,    // sedentary
        < 2.5 => 1.375,  // light
        < 4.5 => 1.55,   // moderate
        _ => 1.725,      // very active
    };

    // Step-adjusted days (#133).
    public const int StepWindowDays = 28;
    public const int MinStepDays = 14;
    public const double KcalPerStepPerKg = 0.0004;
    public const double MaxStepKcal = 400;

    /// <summary>
    /// What a day's steps add to (or take off) its expenditure: the difference from your normal (the median of
    /// <paramref name="recent"/>) times kcal per step, capped. Null when the day has no step count.
    /// </summary>
    public static StepAdjustmentData? StepModifier(int? steps, IEnumerable<int> recent, double weightKg)
    {
        var sorted = recent.Order().ToList();
        if (sorted.Count < MinStepDays) return new StepAdjustmentData(0, 0, NeedsData: true);
        if (steps is not { } today) return null;
        var extra = today - (sorted[sorted.Count / 2] + sorted[(sorted.Count - 1) / 2]) / 2.0;
        var kcal = Math.Clamp(extra * KcalPerStepPerKg * weightKg, -MaxStepKcal, MaxStepKcal);
        return new StepAdjustmentData(
            (int)Math.Round(kcal / 10) * 10, (int)Math.Round(extra / 100) * 100, NeedsData: false);
    }

    /// <summary>
    /// One estimate per day, from the first day with food or a weigh-in (at most <see cref="MaxHistoryDays"/> back) up to
    /// <paramref name="through"/>. Empty when there is nothing logged.
    /// </summary>
    public static IReadOnlyList<DailyExpenditure> Calculate(
        IEnumerable<IntakeDay> intake, IEnumerable<(DateOnly Date, double Kg)> weighIns, double formulaKcal, DateOnly through,
        IEnumerable<ImportedExpenditure>? imported = null)
    {
        var complete = intake.Where(d => d.Complete && d.Date <= through).ToDictionary(d => d.Date, d => d.Kcal);
        var weights = weighIns.Where(w => w.Date <= through).OrderBy(w => w.Date).ToList();
        if (complete.Count == 0 && weights.Count == 0) return [];

        var trend = WeightTrend.Trend(weights.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), w.Kg)));
        var first = new[] { complete.Count > 0 ? complete.Keys.Min() : through, weights.Count > 0 ? weights[0].Date : through }.Min();
        if (first < through.AddDays(-MaxHistoryDays)) first = through.AddDays(-MaxHistoryDays);

        var output = new List<DailyExpenditure>();
        var start = imported?.Where(d => d.Date <= first && d.Date >= first.AddDays(-ImportedMaxAgeDays)).MaxBy(d => d.Date);
        var startQuality = start is null ? EstimateQuality.Formula : EstimateQuality.Imported;
        var estimate = Math.Clamp(start?.Kcal ?? formulaKcal, ExpenditureEstimate.MinKcal, ExpenditureEstimate.MaxKcal);
        var hadData = false;
        for (var day = first; day <= through; day = day.AddDays(1))
        {
            var from = day.AddDays(-(WindowDays - 1));
            var days = Enumerable.Range(0, WindowDays).Select(from.AddDays).Where(complete.ContainsKey).ToList();
            var inWindow = Enumerable.Range(0, weights.Count).Where(i => weights[i].Date >= from && weights[i].Date <= day).ToList();

            string? reason = days.Count < MinCompleteDays ? NeedsLogging
                : inWindow.Count < MinWeighIns
                  || weights[inWindow[^1]].Date.DayNumber - weights[inWindow[0]].Date.DayNumber < MinWeighInSpanDays ? NeedsWeighIns
                : null;

            if (reason is not null)
            {
                output.Add(new DailyExpenditure(day, estimate, hadData ? EstimateQuality.Low : startQuality, reason));
                continue;
            }

            var points = inWindow.Select(i => new WeighIn(
                WeighIn.DayIndex(weights[i].Date),
                Math.Clamp(weights[i].Kg, trend[i] - OutlierKg, trend[i] + OutlierKg))).ToList();
            var kgPerDay = Slope(points);
            var data = days.Average(d => complete[d]) - kgPerDay * KcalPerKg;

            var fullness = Math.Min(1, days.Count / (double)WindowDays) * Math.Min(1, inWindow.Count / (WindowDays * 0.6));
            var step = Math.Clamp(DailyBlend * fullness * (data - estimate), -MaxDailyChange, MaxDailyChange);
            estimate = Math.Clamp(estimate + step, ExpenditureEstimate.MinKcal, ExpenditureEstimate.MaxKcal);
            hadData = true;
            output.Add(new DailyExpenditure(day, estimate, QualityOf(fullness), null));
        }
        return output;
    }

    private static EstimateQuality QualityOf(double fullness) => fullness switch
    {
        >= 0.75 => EstimateQuality.High,
        >= 0.4 => EstimateQuality.Medium,
        _ => EstimateQuality.Low,
    };

    /// <summary>kg per day: the least-squares slope.</summary>
    private static double Slope(IReadOnlyList<WeighIn> points)
    {
        var mx = points.Average(p => (double)p.Day);
        var my = points.Average(p => p.Kg);
        double num = 0, den = 0;
        foreach (var p in points)
        {
            num += (p.Day - mx) * (p.Kg - my);
            den += (p.Day - mx) * (p.Day - mx);
        }
        return den == 0 ? 0 : num / den;
    }
}
