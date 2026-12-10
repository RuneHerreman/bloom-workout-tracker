using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// The daily calories and macros someone aims for from <see cref="From"/> on, until a later set replaces them, plus their own
/// targets for other nutrients (<see cref="Nutrients"/>; the rest follow the reference values).
/// </summary>
public record DailyTargets : ValueObject
{
    public const int MinKcal = 500;
    public const int MaxKcal = 10_000;
    public const int MaxGrams = 1_500;

    public DateOnly From { get; init; }
    public int Kcal { get; init; }
    public int ProteinG { get; init; }
    public int CarbsG { get; init; }
    public int FatG { get; init; }

    /// <summary>With both set, the calories above are the weekly average and training days get more (#130); null = same every day.</summary>
    public int? TrainingShiftPct { get; init; }
    public decimal? TrainingDaysPerWeek { get; init; }

    private List<NutrientOverride> _nutrients = [];
    /// <summary>Your own nutrient targets, one per key; empty = reference values for all.</summary>
    public IReadOnlyList<NutrientOverride> Nutrients => _nutrients.AsReadOnly();

    private DailyTargets() { }

    public static bool IsValid(int kcal, int proteinG, int carbsG, int fatG) =>
        kcal is >= MinKcal and <= MaxKcal && new[] { proteinG, carbsG, fatG }.All(g => g is >= 0 and <= MaxGrams);

    public static DailyTargets Create(DateOnly from, int kcal, int proteinG, int carbsG, int fatG, IEnumerable<NutrientOverride>? nutrients = null)
    {
        if (!IsValid(kcal, proteinG, carbsG, fatG))
            throw new ArgumentException($"Targets need {MinKcal}–{MaxKcal} kcal and 0–{MaxGrams} g per macro.");
        // Copies: EF ties each stored override to one set of targets, so sets never share them.
        var list = nutrients?.Select(n => n with { }).ToList() ?? [];
        if (list.Select(n => n.Key).Distinct(StringComparer.Ordinal).Count() != list.Count)
            throw new ArgumentException("One target per nutrient.");
        return new DailyTargets { From = from, Kcal = kcal, ProteinG = proteinG, CarbsG = carbsG, FatG = fatG, _nutrients = list };
    }

    /// <summary>The same calories and macros with other nutrient targets, applying from <paramref name="from"/>.</summary>
    public DailyTargets WithNutrients(DateOnly from, IEnumerable<NutrientOverride> nutrients) =>
        Create(from, Kcal, ProteinG, CarbsG, FatG, nutrients) with { TrainingShiftPct = TrainingShiftPct, TrainingDaysPerWeek = TrainingDaysPerWeek };

    /// <summary>The same targets, split over training and rest days; null for the same every day.</summary>
    public DailyTargets WithTraining(TrainingSplit? split) =>
        Create(From, Kcal, ProteinG, CarbsG, FatG, Nutrients) with { TrainingShiftPct = split?.ShiftPct, TrainingDaysPerWeek = split?.DaysPerWeek };

    /// <summary>True when training and rest days have different targets.</summary>
    public bool IsSplit => TrainingShiftPct is not null && TrainingDaysPerWeek is not null;

    /// <summary>
    /// What a training or rest day aims for: protein stays, carbs take the difference, and fat what carbs can't give up.
    /// The same as the average when there is no split.
    /// </summary>
    public DailyTargets ForDay(bool trainingDay)
    {
        if (TrainingShiftPct is not { } shift || TrainingDaysPerWeek is not { } days) return this;
        var kcal = TrainingSplit.Create(shift, days).Kcal(Kcal, trainingDay);
        var difference = kcal - Kcal;
        var carbs = CarbsG + Round(difference / 4m);
        if (carbs >= 0) return this with { Kcal = kcal, CarbsG = carbs };
        var left = difference + CarbsG * 4;
        return this with { Kcal = kcal, CarbsG = 0, FatG = Math.Max(0, FatG + Round(left / 9m)) };
    }

    private static int Round(decimal v) => (int)Math.Round(v, MidpointRounding.AwayFromZero);
}
