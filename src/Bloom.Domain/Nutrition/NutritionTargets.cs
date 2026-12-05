using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct NutritionTargetsId(Guid Value) : IEntityId;

/// <summary>
/// The daily calories and macros someone aims for. One per user; set by hand or from the macro calculator,
/// later by the weekly check-in.
/// </summary>
public class NutritionTargets : AggregateRoot<NutritionTargetsId>
{
    public const int MinKcal = 500;
    public const int MaxKcal = 10_000;
    public const int MaxGrams = 1_500;

    public UserId UserId { get; private set; }
    public int Kcal { get; private set; }
    public int ProteinG { get; private set; }
    public int CarbsG { get; private set; }
    public int FatG { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private NutritionTargets() { }

    private NutritionTargets(NutritionTargetsId id, UserId userId) : base(id)
    {
        UserId = userId;
    }

    public static NutritionTargets Create(UserId userId, int kcal, int proteinG, int carbsG, int fatG)
    {
        var t = new NutritionTargets(EntityId.New<NutritionTargetsId>(), userId);
        t.Set(kcal, proteinG, carbsG, fatG);
        return t;
    }

    public void Set(int kcal, int proteinG, int carbsG, int fatG)
    {
        Kcal = kcal;
        ProteinG = proteinG;
        CarbsG = carbsG;
        FatG = fatG;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    public static bool IsValid(int kcal, int proteinG, int carbsG, int fatG) =>
        kcal is >= MinKcal and <= MaxKcal && new[] { proteinG, carbsG, fatG }.All(g => g is >= 0 and <= MaxGrams);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (!IsValid(Kcal, ProteinG, CarbsG, FatG))
            throw new ArgumentException($"Targets need {MinKcal}–{MaxKcal} kcal and 0–{MaxGrams} g per macro.");
    }
}
