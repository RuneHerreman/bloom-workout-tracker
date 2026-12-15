using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct SavedMealId(Guid Value) : IEntityId;

/// <summary>A named group of foods eaten together ("Usual breakfast"), logged in one go.</summary>
public class SavedMeal : AggregateRoot<SavedMealId>
{
    public const int MaxNameLength = 60;
    public const int MaxItems = 30;

    private List<MealItem> _items = [];

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    /// <summary>The picture you picked for it (an icon name, like a food's); null shows its first food's.</summary>
    public string? Icon { get; private set; }
    public IReadOnlyList<MealItem> Items => _items.AsReadOnly();
    public DateTime CreatedAt { get; private set; }

    public Nutrients Totals => _items.Aggregate(Nutrients.Zero, (sum, i) => sum.Plus(i.Nutrients));

    private SavedMeal() { }

    private SavedMeal(SavedMealId id, UserId userId) : base(id)
    {
        UserId = userId;
        CreatedAt = DateTime.UtcNow;
    }

    public static SavedMeal Create(UserId userId, string name, IEnumerable<MealItem> items, string? icon = null)
    {
        var meal = new SavedMeal(EntityId.New<SavedMealId>(), userId)
        {
            Name = name?.Trim() ?? string.Empty,
            Icon = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim(),
            _items = items.ToList(),
        };
        meal.ValidateState();
        return meal;
    }

    public void Rename(string name)
    {
        Name = name?.Trim() ?? string.Empty;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureLessThan(Name.Length, MaxNameLength + 1);
        if (Icon is not null) Asserts.EnsureLessThan(Icon.Length, Food.MaxIconLength + 1);
        Asserts.EnsureNotEmpty(_items);
        Asserts.EnsureLessThan(_items.Count, MaxItems + 1);
    }
}
