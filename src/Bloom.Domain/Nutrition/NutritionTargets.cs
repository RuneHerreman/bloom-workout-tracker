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

    public static NutritionTargets Create(UserId userId, DateOnly from, int kcal, int proteinG, int carbsG, int fatG, TrainingSplit? split = null)
    {
        var t = new NutritionTargets(EntityId.New<NutritionTargetsId>(), userId);
        t.Set(from, kcal, proteinG, carbsG, fatG, split);
        return t;
    }

    /// <summary>
    /// New calorie and macro targets from <paramref name="from"/> on. Anything set for that day or later is replaced; your
    /// own nutrient targets carry over from the ones that applied that day.
    /// </summary>
    public void Set(DateOnly from, int kcal, int proteinG, int carbsG, int fatG, TrainingSplit? split = null)
    {
        var carried = (On(from) ?? (_history.Count > 0 ? _history[0] : null))?.Nutrients ?? [];
        var targets = DailyTargets.Create(from, kcal, proteinG, carbsG, fatG, carried).WithTraining(split);
        _history.RemoveAll(t => t.From >= from);
        _history.Add(targets);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>
    /// Your own nutrient targets from <paramref name="from"/> on (empty: back to the reference values). Calories and macros
    /// stay what they were on each day; earlier days keep their nutrient targets.
    /// </summary>
    public void SetNutrients(DateOnly from, IReadOnlyCollection<NutrientOverride> nutrients)
    {
        var applying = On(from) ?? _history[0];
        for (var i = 0; i < _history.Count; i++)
            if (_history[i].From >= from)
                _history[i] = _history[i].WithNutrients(_history[i].From, nutrients);
        if (_history.All(t => t.From != from))
        {
            _history.Add(applying.WithNutrients(from, nutrients));
            _history.Sort((a, b) => a.From.CompareTo(b.From));
        }
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>
    /// Splits the targets over training and rest days from <paramref name="from"/> on (null: the same every day); the
    /// average stays and earlier days keep theirs. Nothing to split before the first targets.
    /// </summary>
    public void SplitTraining(DateOnly from, TrainingSplit? split)
    {
        for (var i = 0; i < _history.Count; i++)
            if (_history[i].From >= from)
                _history[i] = _history[i].WithTraining(split);
        if (On(from) is { } applying && applying.From != from)
        {
            _history.Add(applying.WithNutrients(from, applying.Nutrients).WithTraining(split));
            _history.Sort((a, b) => a.From.CompareTo(b.From));
        }
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>The targets for a training or rest day; null before the first were set.</summary>
    public DailyTargets? On(DateOnly date, bool trainingDay) => On(date)?.ForDay(trainingDay);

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
