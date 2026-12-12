using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <summary>What a check-in needs: your expenditure, weight and resting energy, your goal, and your current target.</summary>
/// <param name="PreviousKcal">The calorie target in effect; null without targets.</param>
/// <param name="LimitApplies">False right after the goal changed: the suggestion may then move further than a normal week.</param>
/// <param name="WeightKg">The trend weight: compared with the goal's target weight.</param>
public sealed record CheckInInputs(
    double ExpenditureKcal, double WeightKg, double BmrKcal, NutritionGoal Goal, int? PreviousKcal, bool LimitApplies);

/// <summary>
/// The weekly check-in's suggestion (#111). Pure maths, no I/O; the same rules as the macro calculator
/// (<c>calorieTarget</c> and <c>macroTargets</c> in <c>frontend/bloom/src/utils/bodyMath.ts</c>).
/// <list type="number">
/// <item>Calories: expenditure ± rate × weight × <see cref="Expenditure.KcalPerKg"/> / 7; just expenditure (maintenance)
/// once the weight has reached the goal's target weight (#193).</item>
/// <item>A normal week moves the target at most <see cref="MaxWeeklyChange"/> kcal from the current one, so one odd
/// week of data doesn't swing it; not after the goal itself changed.</item>
/// <item>Never below resting energy × <see cref="MinIntakeFactor"/> (the macro calculator's floor). The floor wins over
/// the limit.</item>
/// <item>Rounded to 10 kcal. Protein first (g/kg, to 5 g), then fat (a share of calories by
/// <see cref="MacroSplit"/>, at least <see cref="FatMinPerKg"/> g/kg, to 5 g), carbs take the rest, so the three add up
/// to the calories within rounding.</item>
/// </list>
/// </summary>
public static class CheckInMath
{
    public const int MaxWeeklyChange = 150;
    public const double MinIntakeFactor = 1.1;
    public const double FatMinPerKg = 0.6;

    public static double FatShare(MacroSplit split) => split switch
    {
        MacroSplit.LowFat => 0.20,
        MacroSplit.LowCarb => 0.40,
        _ => 0.25,
    };

    public static CheckInSuggestion Suggest(CheckInInputs i)
    {
        var rate = i.Goal.HasReachedTarget(i.WeightKg) ? 0 : (double)i.Goal.SignedRatePct;
        var delta = i.WeightKg * rate / 100 * Expenditure.KcalPerKg / 7;
        var kcal = i.ExpenditureKcal + delta;

        var limited = false;
        if (i.LimitApplies && i.PreviousKcal is { } previous && Math.Abs(kcal - previous) > MaxWeeklyChange)
        {
            kcal = previous + Math.Sign(kcal - previous) * MaxWeeklyChange;
            limited = true;
        }

        var floor = i.BmrKcal * MinIntakeFactor;
        var floorApplied = kcal < floor;
        if (floorApplied)
        {
            kcal = floor;
            limited = false;
        }

        var rounded = Math.Clamp(RoundTo(kcal, 10), NutritionTargets.MinKcal, NutritionTargets.MaxKcal);
        var (protein, carbs, fat) = Macros(rounded, i.WeightKg, (double)i.Goal.ProteinPerKg, i.Goal.Split);
        return new CheckInSuggestion(
            RoundTo(i.ExpenditureKcal, 10), i.PreviousKcal, rounded, protein, carbs, fat, floorApplied, limited);
    }

    public static (int ProteinG, int CarbsG, int FatG) Macros(int kcal, double weightKg, double proteinPerKg, MacroSplit split)
    {
        var protein = RoundTo(weightKg * proteinPerKg, 5);
        var fat = RoundTo(Math.Max(kcal * FatShare(split) / 9, weightKg * FatMinPerKg), 5);
        var carbs = Math.Max(0, RoundTo((kcal - protein * 4.0 - fat * 9.0) / 4, 5));
        return (protein, carbs, fat);
    }

    private static int RoundTo(double value, int step) =>
        (int)(Math.Round(value / step, MidpointRounding.AwayFromZero) * step);
}
