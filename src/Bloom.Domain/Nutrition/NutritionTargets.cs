using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct NutritionTargetsId(Guid Value) : IEntityId;

/// <summary>
/// The daily calories and macros someone aims for, with their history (#111): each change applies from a date on, so
/// past days keep the targets they had. One per user; set by hand, from the macro calculator or by accepting a weekly
/// check-in.
/// </summary>
public class NutritionTargets : AggregateRoot<NutritionTargetsId>
{
    public const int MinKcal = DailyTargets.MinKcal;
    public const int MaxKcal = DailyTargets.MaxKcal;
    public const int MaxGrams = DailyTargets.MaxGrams;

    private readonly List<DailyTargets> _history = [];

    public UserId UserId { get; private set; }
    /// <summary>Oldest first, at most one per date. Never empty.</summary>
    public IReadOnlyList<DailyTargets> History => _history.AsReadOnly();
    public DateTime UpdatedAt { get; private set; }

    /// <summary>The latest targets.</summary>
    public DailyTargets Current => _history[^1];

    private NutritionTargets() { }

    private NutritionTargets(NutritionTargetsId id, UserId userId) : base(id)
    {
        UserId = userId;
    }

    public static NutritionTargets Create(UserId userId, DateOnly from, int kcal, int proteinG, int carbsG, int fatG)
    {
        var t = new NutritionTargets(EntityId.New<NutritionTargetsId>(), userId);
        t.Set(from, kcal, proteinG, carbsG, fatG);
        return t;
    }

    /// <summary>New targets from <paramref name="from"/> on. Anything set for that day or later is replaced.</summary>
    public void Set(DateOnly from, int kcal, int proteinG, int carbsG, int fatG)
    {
        var targets = DailyTargets.Create(from, kcal, proteinG, carbsG, fatG);
        _history.RemoveAll(t => t.From >= from);
        _history.Add(targets);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>The targets that applied on <paramref name="date"/>; null before the first were set.</summary>
    public DailyTargets? On(DateOnly date) => _history.LastOrDefault(t => t.From <= date);

    public static bool IsValid(int kcal, int proteinG, int carbsG, int fatG) => DailyTargets.IsValid(kcal, proteinG, carbsG, fatG);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (_history.Count == 0)
            throw new ArgumentException("Targets need at least one set of values.");
    }
}
