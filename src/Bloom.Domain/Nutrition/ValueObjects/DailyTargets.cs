using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>The daily calories and macros someone aims for from <see cref="From"/> on, until a later set replaces them.</summary>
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

    private DailyTargets() { }

    public static bool IsValid(int kcal, int proteinG, int carbsG, int fatG) =>
        kcal is >= MinKcal and <= MaxKcal && new[] { proteinG, carbsG, fatG }.All(g => g is >= 0 and <= MaxGrams);

    public static DailyTargets Create(DateOnly from, int kcal, int proteinG, int carbsG, int fatG)
    {
        if (!IsValid(kcal, proteinG, carbsG, fatG))
            throw new ArgumentException($"Targets need {MinKcal}–{MaxKcal} kcal and 0–{MaxGrams} g per macro.");
        return new DailyTargets { From = from, Kcal = kcal, ProteinG = proteinG, CarbsG = carbsG, FatG = fatG };
    }
}
