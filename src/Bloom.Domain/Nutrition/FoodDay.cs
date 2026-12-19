using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodDayId(Guid Value) : IEntityId;

/// <summary>One entry of an import for <see cref="FoodDay.ReplaceImported"/>: totals, time, and the amount as the other app logged it.</summary>
public sealed record ImportedFoodEntry(string Name, Nutrients Nutrients, DateTime LoggedAt, decimal? Grams = null, string? ServingName = null, decimal? ServingCount = null);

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

    /// <summary>Millilitres of drinking water logged (1 g of water is 1 ml); other foods' water content doesn't count.</summary>
    public int WaterMl => (int)Math.Round(_entries.Where(e => e.IsWater).Sum(e => e.Nutrients[NutrientCatalog.Water] ?? 0), MidpointRounding.AwayFromZero);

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
        Guid? clientId, Food food, decimal grams, string? servingName = null, decimal? servingCount = null, DateTime? at = null)
    {
        if (food.UserId != UserId) throw new ArgumentException("A food can only be logged by its owner.", nameof(food));
        if (Existing(clientId) is { } existing) return existing;
        return Add(FoodEntry.ForFood(clientId, food.Id, food.Name, food.Brand, food.Per100G, grams, servingName, servingCount, food.IsDrinkingWater), at);
    }

    /// <summary>Logs totals without a food ("restaurant, ~900 kcal"). Idempotent by <paramref name="clientId"/> like <see cref="LogFood"/>.</summary>
    public FoodEntry QuickAdd(Guid? clientId, string name, Nutrients nutrients, DateTime? at = null)
    {
        if (Existing(clientId) is { } existing) return existing;
        return Add(FoodEntry.QuickAdd(clientId, name, nutrients), at);
    }

    /// <summary>
    /// Stores an entry pushed through the ingest API under its (source, externalId): a new one, or the one already on
    /// this day with the new values. Returns whether it was new.
    /// </summary>
    public bool Push(string source, string externalId, string name, Nutrients nutrients, DateTime at, string? amountText = null)
    {
        var time = TimeOnDay(at);
        if (Pushed(source, externalId) is { } existing)
        {
            existing.Repush(name, nutrients, time, amountText);
            return false;
        }
        if (_entries.Count >= MaxEntries) throw new ArgumentException($"A day holds at most {MaxEntries} entries.");
        _entries.Add(FoodEntry.Pushed(source, externalId, name, nutrients, time, amountText));
        ValidateState();
        return true;
    }

    public FoodEntry? Pushed(string source, string externalId) =>
        _entries.FirstOrDefault(e => e.Source == source && e.ExternalId == externalId);

    /// <summary>
    /// Logs a saved or copied item. With <paramref name="food"/> (the item's food, still in
    /// the user's list) it takes the food's current values; without, the values the item was saved with.
    /// Idempotent by <paramref name="clientId"/> like <see cref="LogFood"/>.
    /// </summary>
    public FoodEntry Repeat(Guid? clientId, MealItem item, Food? food, DateTime? at = null)
    {
        if (Existing(clientId) is { } existing) return existing;
        if (item.IsQuickAdd) return Add(FoodEntry.QuickAdd(clientId, item.Name, item.Nutrients), at);
        if (food is not null && food.Id == item.FoodId)
            return LogFood(clientId, food, item.Grams!.Value, item.ServingName, item.ServingCount, at);
        return Add(FoodEntry.ForFood(clientId, item.FoodId!.Value, item.Name, item.Brand, item.Per100G!,
            item.Grams!.Value, item.ServingName, item.ServingCount), at);
    }

    /// <summary>
    /// Whether <paramref name="at"/> can be a time on this day: within 26 hours of noon UTC, so every time zone's
    /// local day fits (the date is the client's local date).
    /// </summary>
    public bool IsTimeOnDay(DateTime at) =>
        Math.Abs((at.ToUniversalTime() - Date.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc)).TotalHours) <= 26;

    /// <summary>Moves an entry to another time on this day (the timeline's hour).</summary>
    public FoodEntry MoveTo(FoodEntryId entryId, DateTime at)
    {
        var entry = Find(entryId);
        entry.SetLoggedAt(TimeOnDay(at));
        return entry;
    }

    /// <summary>Changes how much of the food was eaten.</summary>
    public FoodEntry UpdateAmount(FoodEntryId entryId, decimal grams, string? servingName = null, decimal? servingCount = null)
    {
        var entry = Find(entryId);
        entry.SetAmount(grams, servingName, servingCount);
        return entry;
    }

    /// <summary>Changes a quick add's name and totals.</summary>
    public FoodEntry UpdateQuickAdd(FoodEntryId entryId, string name, Nutrients nutrients)
    {
        var entry = Find(entryId);
        entry.SetQuick(name, nutrients);
        return entry;
    }

    public void Remove(FoodEntryId entryId) => _entries.Remove(Find(entryId));

    public void SetStatus(FoodDayStatus status) => Status = status;

    /// <summary>Something was logged in Bloom itself (not by an import).</summary>
    public bool HasOwnEntries => _entries.Any(e => !e.Imported);

    /// <summary>
    /// Puts an import's entries on this day, replacing what an earlier import put there, so importing a newer export
    /// updates the day instead of adding it twice. A day with entries of your own is left to you.
    /// </summary>
    public IReadOnlyList<FoodEntry> ReplaceImported(IReadOnlyList<ImportedFoodEntry> entries)
    {
        if (HasOwnEntries) throw new InvalidOperationException("This day has food logged in Bloom.");
        if (entries.Count > MaxEntries) throw new ArgumentException($"A day holds at most {MaxEntries} entries.", nameof(entries));
        var added = entries.Select(e => FoodEntry.FromImport(e.Name, e.Nutrients, e.LoggedAt, e.Grams, e.ServingName, e.ServingCount)).ToList();
        _entries.Clear();
        _entries.AddRange(added.OrderBy(e => e.LoggedAt));
        ValidateState();
        return added;
    }

    /// <summary>Takes out the imported entries with these ids (an undone import). Returns how many went.</summary>
    public int RemoveImported(IReadOnlySet<Guid> entryIds) =>
        _entries.RemoveAll(e => e.Imported && entryIds.Contains(e.Id.Value));

    public bool IsEmpty => _entries.Count == 0;

    public bool HasEntry(FoodEntryId entryId) => _entries.Any(e => e.Id == entryId);

    private FoodEntry? Existing(Guid? clientId) =>
        clientId is { } id ? _entries.FirstOrDefault(e => e.ClientId == id) : null;

    private FoodEntry Find(FoodEntryId entryId) =>
        _entries.FirstOrDefault(e => e.Id == entryId)
        ?? throw new KeyNotFoundException($"No entry {entryId.Value} on {Date}.");

    private DateTime TimeOnDay(DateTime at) => IsTimeOnDay(at)
        ? at.ToUniversalTime()
        : throw new ArgumentException($"{at:O} isn't on {Date}.", nameof(at));

    private FoodEntry Add(FoodEntry entry, DateTime? at = null)
    {
        if (at is { } time) entry.SetLoggedAt(TimeOnDay(time));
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
