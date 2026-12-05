using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodDayId(Guid Value) : IEntityId;

/// <summary>
/// Whether a day's log is the whole story. <see cref="Incomplete"/> means "I didn't log everything", so anything that
/// learns from intake (the expenditure estimate) leaves the day out instead of reading it as a big deficit.
/// </summary>
public enum FoodDayStatus
{
    Complete,
    Incomplete
}

/// <summary>Everything a user logged eating on one date. One per user per day, created by its first entry.</summary>
public class FoodDay : AggregateRoot<FoodDayId>
{
    public const int MaxEntries = 200;

    private readonly List<FoodEntry> _entries = [];

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public FoodDayStatus Status { get; private set; }
    public IReadOnlyList<FoodEntry> Entries => _entries.AsReadOnly();

    public Nutrients Totals => _entries.Aggregate(Nutrients.Zero, (sum, e) => sum.Plus(e.Nutrients));

    private FoodDay() { }

    private FoodDay(FoodDayId id, UserId userId, DateOnly date) : base(id)
    {
        UserId = userId;
        Date = date;
        Status = FoodDayStatus.Complete;
    }

    public static FoodDay Create(UserId userId, DateOnly date)
    {
        var day = new FoodDay(EntityId.New<FoodDayId>(), userId, date);
        day.ValidateState();
        return day;
    }

    /// <summary>
    /// Logs an amount of a food. A <paramref name="clientId"/> already on this day returns that entry unchanged,
    /// so a replayed offline save never adds it twice.
    /// </summary>
    public FoodEntry LogFood(
        Guid? clientId, Meal meal, Food food, decimal grams, string? servingName = null, decimal? servingCount = null)
    {
        if (food.UserId != UserId) throw new ArgumentException("A food can only be logged by its owner.", nameof(food));
        if (Existing(clientId) is { } existing) return existing;
        return Add(FoodEntry.ForFood(clientId, meal, food.Id, food.Name, food.Brand, food.Per100G, grams, servingName, servingCount));
    }

    /// <summary>Logs totals without a food ("restaurant, ~900 kcal"). Idempotent by <paramref name="clientId"/> like <see cref="LogFood"/>.</summary>
    public FoodEntry QuickAdd(Guid? clientId, Meal meal, string name, Nutrients nutrients)
    {
        if (Existing(clientId) is { } existing) return existing;
        return Add(FoodEntry.QuickAdd(clientId, meal, name, nutrients));
    }

    /// <summary>Changes how much of the food was eaten, and in which meal.</summary>
    public FoodEntry UpdateAmount(FoodEntryId entryId, Meal meal, decimal grams, string? servingName = null, decimal? servingCount = null)
    {
        var entry = Find(entryId);
        entry.MoveTo(meal);
        entry.SetAmount(grams, servingName, servingCount);
        return entry;
    }

    /// <summary>Changes a quick add's name, totals and meal.</summary>
    public FoodEntry UpdateQuickAdd(FoodEntryId entryId, Meal meal, string name, Nutrients nutrients)
    {
        var entry = Find(entryId);
        entry.MoveTo(meal);
        entry.SetQuick(name, nutrients);
        return entry;
    }

    public void Remove(FoodEntryId entryId) => _entries.Remove(Find(entryId));

    public void SetStatus(FoodDayStatus status) => Status = status;

    public bool HasEntry(FoodEntryId entryId) => _entries.Any(e => e.Id == entryId);

    private FoodEntry? Existing(Guid? clientId) =>
        clientId is { } id ? _entries.FirstOrDefault(e => e.ClientId == id) : null;

    private FoodEntry Find(FoodEntryId entryId) =>
        _entries.FirstOrDefault(e => e.Id == entryId)
        ?? throw new KeyNotFoundException($"No entry {entryId.Value} on {Date}.");

    private FoodEntry Add(FoodEntry entry)
    {
        _entries.Add(entry);
        ValidateState();
        return entry;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureLessThan(_entries.Count, MaxEntries + 1);
    }
}
