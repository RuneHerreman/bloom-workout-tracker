using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// One thing eaten, without the day: an amount of a food (with that food's values per 100 g at the time) or a quick
/// add. Saved meals are made of these, and copying a day turns its entries into these and back.
/// </summary>
public record MealItem : ValueObject
{
    public FoodId? FoodId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string? Brand { get; init; }
    /// <summary>The food's values when the item was taken; used when the food no longer exists. Null for a quick add.</summary>
    public Nutrients? Per100G { get; init; }
    public decimal? Grams { get; init; }
    public string? ServingName { get; init; }
    public decimal? ServingCount { get; init; }
    /// <summary>What the item adds up to; a quick add's totals.</summary>
    public Nutrients Nutrients { get; init; } = Nutrients.Zero;

    public bool IsQuickAdd => FoodId is null;

    private MealItem() { }

    public static MealItem From(FoodEntry entry)
    {
        var item = new MealItem
        {
            FoodId = entry.FoodId,
            Name = entry.Name,
            Brand = entry.Brand,
            // Own copies: EF tracks owned values by instance, and the entry keeps its own.
            Per100G = entry.Per100G is null ? null : entry.Per100G with { },
            Grams = entry.Grams,
            ServingName = entry.ServingName,
            ServingCount = entry.ServingCount,
            Nutrients = entry.Nutrients with { },
        };
        item.Validate();
        return item;
    }

    /// <summary>An amount of one of your foods, not taken from a logged entry.</summary>
    public static MealItem Of(Food food, decimal grams)
    {
        var item = new MealItem
        {
            FoodId = food.Id,
            Name = food.Name,
            Brand = food.Brand,
            Per100G = food.Per100G with { },
            Grams = grams,
            Nutrients = food.For(grams),
        };
        item.Validate();
        return item;
    }

    private void Validate()
    {
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureNotEmpty(Nutrients);
        if (IsQuickAdd) return;
        Asserts.EnsureNotEmpty(Per100G);
        Asserts.EnsureGreaterThan(Grams ?? 0, 0m);
    }
}
