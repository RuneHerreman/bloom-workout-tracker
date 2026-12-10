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
        var list = nutrients?.ToList() ?? [];
        if (list.Select(n => n.Key).Distinct(StringComparer.Ordinal).Count() != list.Count)
            throw new ArgumentException("One target per nutrient.");
        return new DailyTargets { From = from, Kcal = kcal, ProteinG = proteinG, CarbsG = carbsG, FatG = fatG, _nutrients = list };
    }

    /// <summary>The same calories and macros with other nutrient targets, applying from <paramref name="from"/>.</summary>
    public DailyTargets WithNutrients(DateOnly from, IEnumerable<NutrientOverride> nutrients) =>
        Create(from, Kcal, ProteinG, CarbsG, FatG, nutrients);
}
