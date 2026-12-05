using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodEntryId(Guid Value) : IEntityId;

public enum Meal
{
    Breakfast,
    Lunch,
    Dinner,
    Snacks
}

/// <summary>
/// One thing eaten on a day. Either an amount of a food (its per-100 g values are copied in, so later edits to the
/// food don't change this entry) or a quick add: a name and the totals, with no food behind it.
/// </summary>
public class FoodEntry : Entity<FoodEntryId>
{
    public const decimal MaxGrams = 10_000m;
    public const int MaxNameLength = Food.MaxNameLength;

    /// <summary>Id the client made up when it first sent this entry (offline outbox); a retry with it is the same entry.</summary>
    public Guid? ClientId { get; private set; }
    public Meal Meal { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string? Brand { get; private set; }
    /// <summary>The food it was logged from; null for a quick add. The food may since have been changed or deleted.</summary>
    public FoodId? FoodId { get; private set; }
    /// <summary>The food's values when it was logged; null for a quick add.</summary>
    public Nutrients? Per100G { get; private set; }
    public decimal? Grams { get; private set; }
    /// <summary>The portion it was entered in ("2 × slice"), only to show it the same way again.</summary>
    public string? ServingName { get; private set; }
    public decimal? ServingCount { get; private set; }
    /// <summary>What this entry adds to the day.</summary>
    public Nutrients Nutrients { get; private set; } = Nutrients.Zero;
    public DateTime LoggedAt { get; private set; }

    public bool IsQuickAdd => FoodId is null;

    private FoodEntry() { }

    private FoodEntry(FoodEntryId id, Guid? clientId, Meal meal) : base(id)
    {
        ClientId = clientId;
        Meal = meal;
        LoggedAt = DateTime.UtcNow;
    }

    internal static FoodEntry ForFood(
        Guid? clientId, Meal meal, FoodId foodId, string name, string? brand, Nutrients per100G,
        decimal grams, string? servingName, decimal? servingCount)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), clientId, meal)
        {
            FoodId = foodId,
            Name = name.Trim(),
            Brand = brand,
            Per100G = per100G,
        };
        e.SetAmount(grams, servingName, servingCount);
        return e;
    }

    internal static FoodEntry QuickAdd(Guid? clientId, Meal meal, string name, Nutrients nutrients)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), clientId, meal);
        e.SetQuick(name, nutrients);
        return e;
    }

    internal void MoveTo(Meal meal) => Meal = meal;

    internal void SetAmount(decimal grams, string? servingName, decimal? servingCount)
    {
        if (IsQuickAdd) throw new InvalidOperationException("A quick add has no amount; change its totals instead.");
        Grams = Math.Round(grams, 1, MidpointRounding.AwayFromZero);
        var hasServing = !string.IsNullOrWhiteSpace(servingName) && servingCount is > 0;
        ServingName = hasServing ? servingName!.Trim() : null;
        ServingCount = hasServing ? servingCount : null;
        Nutrients = Per100G!.Scale(Grams.Value / 100m);
        ValidateState();
    }

    internal void SetQuick(string name, Nutrients nutrients)
    {
        if (!IsQuickAdd) throw new InvalidOperationException("Only a quick add has its totals set directly.");
        Name = string.IsNullOrWhiteSpace(name) ? "Quick add" : name.Trim();
        Nutrients = nutrients;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureLessThan(Name.Length, MaxNameLength + 1);
        Asserts.EnsureNotEmpty(Nutrients);
        if (IsQuickAdd) return;
        Asserts.EnsureNotEmpty(Per100G);
        Asserts.EnsureGreaterThan(Grams ?? 0, 0m);
        Asserts.EnsureLessThan(Grams ?? 0, MaxGrams + 0.1m);
    }
}
