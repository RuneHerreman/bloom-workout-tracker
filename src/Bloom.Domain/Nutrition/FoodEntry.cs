using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodEntryId(Guid Value) : IEntityId;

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
    /// <summary>Came from a file import (a MacroFactor export): a later import of the same day replaces it.</summary>
    public bool Imported { get; private set; }
    /// <summary>Who pushed it through the ingest API ("MyShortcut"); null otherwise. With <see cref="ExternalId"/> its key there.</summary>
    public string? Source { get; private set; }
    public string? ExternalId { get; private set; }
    /// <summary>The amount as the pushing client worded it ("2 slices"), only shown.</summary>
    public string? AmountText { get; private set; }

    public const int MaxSourceLength = 40;
    public const int MaxExternalIdLength = 200;
    public const int MaxAmountTextLength = 60;

    /// <summary>Drinking water (<see cref="Food.DrinkingWaterId"/>): its water counts toward the day's water total.</summary>
    public bool IsWater { get; private set; }

    public bool IsQuickAdd => FoodId is null;

    private FoodEntry() { }

    private FoodEntry(FoodEntryId id, Guid? clientId) : base(id)
    {
        ClientId = clientId;
        LoggedAt = DateTime.UtcNow;
    }

    internal static FoodEntry ForFood(
        Guid? clientId, FoodId foodId, string name, string? brand, Nutrients per100G,
        decimal grams, string? servingName, decimal? servingCount, bool water = false)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), clientId)
        {
            FoodId = foodId,
            IsWater = water,
            Name = name.Trim(),
            Brand = brand,
            // Its own copy: EF tracks owned values by instance, so one shared with the food (or a saved meal) would be moved.
            Per100G = per100G with { },
        };
        e.SetAmount(grams, servingName, servingCount);
        return e;
    }

    internal static FoodEntry QuickAdd(Guid? clientId, string name, Nutrients nutrients)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), clientId);
        e.SetQuick(name, nutrients);
        return e;
    }

    /// <summary>
    /// An entry from an import: totals like a quick add, with the amount the other app logged kept for display
    /// (it isn't linked to a food, so it can't be rescaled).
    /// </summary>
    internal static FoodEntry FromImport(string name, Nutrients nutrients, DateTime loggedAt, decimal? grams, string? servingName, decimal? servingCount)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), null) { Imported = true, LoggedAt = loggedAt };
        e.SetQuick(name, nutrients);
        if (grams is > 0 and <= MaxGrams)
        {
            e.Grams = Math.Round(grams.Value, 1, MidpointRounding.AwayFromZero);
            var hasServing = !string.IsNullOrWhiteSpace(servingName) && servingCount is > 0 && servingName.Trim().Length <= MaxNameLength;
            e.ServingName = hasServing ? servingName!.Trim() : null;
            e.ServingCount = hasServing ? servingCount : null;
        }
        return e;
    }

    /// <summary>An entry pushed by a script or another app: a quick add that remembers its key, so a re-push updates it.</summary>
    internal static FoodEntry Pushed(string source, string externalId, string name, Nutrients nutrients, DateTime loggedAt, string? amountText)
    {
        var e = new FoodEntry(EntityId.New<FoodEntryId>(), null) { Source = source, ExternalId = externalId };
        e.Repush(name, nutrients, loggedAt, amountText);
        return e;
    }

    internal void Repush(string name, Nutrients nutrients, DateTime loggedAt, string? amountText)
    {
        SetQuick(name, nutrients);
        LoggedAt = loggedAt;
        AmountText = string.IsNullOrWhiteSpace(amountText) ? null : amountText.Trim();
    }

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

    internal void SetLoggedAt(DateTime at) => LoggedAt = at;

    internal void SetQuick(string name, Nutrients nutrients)
    {
        if (!IsQuickAdd) throw new InvalidOperationException("Only a quick add has its totals set directly.");
        Name = string.IsNullOrWhiteSpace(name) ? "Quick add" : name.Trim();
        Nutrients = nutrients with { };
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
