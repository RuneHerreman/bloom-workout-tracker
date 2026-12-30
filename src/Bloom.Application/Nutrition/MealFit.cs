namespace Bloom.Application.Nutrition;

public readonly record struct Macros(double Kcal, double Protein, double Carbs, double Fat)
{
    public static Macros operator +(Macros a, Macros b) => new(a.Kcal + b.Kcal, a.Protein + b.Protein, a.Carbs + b.Carbs, a.Fat + b.Fat);
    public static Macros operator -(Macros a, Macros b) => new(a.Kcal - b.Kcal, a.Protein - b.Protein, a.Carbs - b.Carbs, a.Fat - b.Fat);
    public static Macros operator *(Macros a, double s) => new(a.Kcal * s, a.Protein * s, a.Carbs * s, a.Fat * s);
    public static Macros Of(NutrientsData per100G, double grams) =>
        new Macros((double)per100G.Kcal, (double)per100G.ProteinG, (double)per100G.CarbsG, (double)per100G.FatG) * (grams / 100);
}

/// <summary>A food at an amount, with its portion weight when it has one.</summary>
public readonly record struct FitItem(NutrientsData Per100G, double Grams, double? Portion)
{
    /// <summary>
    /// Sauce, oil, butter, a spoon of something: nearly all fat, or at most <see cref="MealFit.SpoonGrams"/>. A bigger meal doesn't
    /// take more of it.
    /// </summary>
    public bool Fixed => Grams <= MealFit.SpoonGrams || (Per100G.Kcal > 0 && Per100G.FatG * 9 >= Per100G.Kcal * 0.8m);
}

/// <param name="Factor">What the whole meal was multiplied by.</param>
/// <param name="Grams">The rounded amount of each item, in order.</param>
/// <param name="Fit">1 = exactly the budget, 0 = nowhere near.</param>
public sealed record FittedMeal(double Factor, IReadOnlyList<double> Grams, Macros Totals, double Fit);

/// <summary>
/// How well a meal fits what a meal has room for (#181, #182): a weighted least-squares error with each macro divided by
/// its budget (or a tenth of the day's target when the budget is smaller). Pure maths.
/// </summary>
public static class MealFit
{
    public const double MinFactor = 0.5;
    /// <summary>A quarter more is a bigger plate; beyond that it's another meal (five eggs, half a kilo of chicken and rice).</summary>
    public const double MaxFactor = 1.25;
    public const double SpoonGrams = 30;
    public const double Step = 5;
    private const double KcalWeight = 2, ProteinWeight = 3, CarbsWeight = 1, FatWeight = 1;
    private const double Weights = KcalWeight + ProteinWeight + CarbsWeight + FatWeight;

    public static Macros Scale(Macros budget, Macros dayTarget) => new(
        Math.Max(Math.Max(budget.Kcal, dayTarget.Kcal / 10), 1), Math.Max(Math.Max(budget.Protein, dayTarget.Protein / 10), 1),
        Math.Max(Math.Max(budget.Carbs, dayTarget.Carbs / 10), 1), Math.Max(Math.Max(budget.Fat, dayTarget.Fat / 10), 1));

    private static double Dot(Macros a, Macros b, Macros scale) =>
        KcalWeight * a.Kcal * b.Kcal / (scale.Kcal * scale.Kcal) + ProteinWeight * a.Protein * b.Protein / (scale.Protein * scale.Protein)
        + CarbsWeight * a.Carbs * b.Carbs / (scale.Carbs * scale.Carbs) + FatWeight * a.Fat * b.Fat / (scale.Fat * scale.Fat);

    /// <summary>The weighted RMS error of a gap, 0 = none.</summary>
    public static double Error(Macros gap, Macros scale) => Math.Sqrt(Dot(gap, gap, scale) / Weights);

    /// <summary>Whole portions when the usual amount is at least one, else steps of 5 g; never nothing.</summary>
    public static double Round(double grams, double usual, double? portion)
    {
        var step = portion is { } p && p > 0 && p <= usual ? p : Step;
        return Math.Max(1, Math.Round(grams / step, MidpointRounding.AwayFromZero)) * step;
    }

    /// <summary>One portion factor for the whole meal, except what stays as it is (<see cref="FitItem.Fixed"/>).</summary>
    public static FittedMeal Fit(IReadOnlyList<FitItem> items, Macros budget, Macros dayTarget)
    {
        var scale = Scale(budget, dayTarget);
        Macros Sum(bool stays) => items.Where(i => i.Fixed == stays).Aggregate(default(Macros), (sum, i) => sum + Macros.Of(i.Per100G, i.Grams));
        var usual = Sum(stays: false);
        var square = Dot(usual, usual, scale);
        var factor = square > 0 ? Math.Clamp(Dot(usual, budget - Sum(stays: true), scale) / square, MinFactor, MaxFactor) : 1;
        var grams = items.Select(i => i.Fixed ? i.Grams : Round(i.Grams * factor, i.Grams, i.Portion)).ToList();
        var totals = items.Zip(grams, (i, g) => Macros.Of(i.Per100G, g)).Aggregate(default(Macros), (sum, m) => sum + m);
        return new FittedMeal(factor, grams, totals, Math.Clamp(1 - Error(totals - budget, scale), 0, 1));
    }

    /// <summary>The amount of one more food that best closes <paramref name="gap"/>, 0.5-1.5 times the usual amount.</summary>
    public static double Complement(FitItem food, Macros gap, Macros scale)
    {
        var per100 = Macros.Of(food.Per100G, 100);
        var square = Dot(per100, per100, scale);
        if (square <= 0) return 0;
        double min = food.Grams * 0.5, max = food.Grams * 1.5;
        var grams = Math.Clamp(Dot(per100, gap, scale) / square * 100, min, max);
        var rounded = Round(grams, food.Grams, food.Portion);
        var step = food.Portion is { } p && p > 0 && p <= food.Grams ? p : Step;
        return rounded > max ? Math.Max(step, rounded - step) : rounded;
    }
}
