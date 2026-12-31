using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct ExpenditureHistoryId(Guid Value) : IEntityId;

/// <summary>
/// A user's daily expenditure estimates (#110), worked out from intake and the weight trend. One per user. It is derived
/// data: recalculated nightly and soon after a food day or weigh-in changes (<see cref="IsStale"/>).
/// </summary>
public class ExpenditureHistory : AggregateRoot<ExpenditureHistoryId>
{
    private readonly List<ExpenditureEstimate> _estimates = [];
    private readonly List<ImportedExpenditure> _imported = [];

    public UserId UserId { get; private set; }
    /// <summary>Oldest first, at most one per date.</summary>
    public IReadOnlyList<ExpenditureEstimate> Estimates => _estimates.AsReadOnly();
    /// <summary>Estimates from an imported export (MacroFactor), oldest first; <see cref="Replace"/> leaves them alone.</summary>
    public IReadOnlyList<ImportedExpenditure> Imported => _imported.AsReadOnly();
    /// <summary>Food or weight changed since the last calculation.</summary>
    public bool IsStale { get; private set; }
    public DateTime? CalculatedAt { get; private set; }

    private ExpenditureHistory() { }

    private ExpenditureHistory(ExpenditureHistoryId id, UserId userId) : base(id)
    {
        UserId = userId;
        IsStale = true;
    }

    public static ExpenditureHistory Create(UserId userId)
    {
        var h = new ExpenditureHistory(EntityId.New<ExpenditureHistoryId>(), userId);
        h.ValidateState();
        return h;
    }

    public void MarkStale() => IsStale = true;

    /// <summary>
    /// A calculation starts. Saved before its inputs are read, so food that changes while it runs marks the estimates
    /// stale again instead of being overlooked.
    /// </summary>
    public void StartCalculation() => IsStale = false;

    /// <summary>Replaces every estimate with a fresh calculation.</summary>
    public void Replace(IEnumerable<ExpenditureEstimate> estimates, DateTime calculatedAt)
    {
        var sorted = estimates.OrderBy(e => e.Date).ToList();
        if (sorted.Select(e => e.Date).Distinct().Count() != sorted.Count)
            throw new ArgumentException("One estimate per day.", nameof(estimates));
        _estimates.Clear();
        _estimates.AddRange(sorted.Select(e => e with { })); // own copies: EF tracks owned values by instance
        CalculatedAt = calculatedAt;
        IsStale = false;
    }

    /// <summary>Adds an import's estimates; a day already imported takes the newer value.</summary>
    public void SetImported(IEnumerable<ImportedExpenditure> days)
    {
        var byDate = _imported.ToDictionary(d => d.Date);
        foreach (var d in days) byDate[d.Date] = d with { };
        _imported.Clear();
        _imported.AddRange(byDate.Values.OrderBy(d => d.Date));
    }

    /// <summary>Takes out the imported estimates for these days (an undone import). Returns how many went.</summary>
    public int RemoveImported(IReadOnlySet<DateOnly> dates) => _imported.RemoveAll(d => dates.Contains(d.Date));

    /// <summary>The latest estimate on or before <paramref name="date"/>.</summary>
    public ExpenditureEstimate? On(DateOnly date) => _estimates.LastOrDefault(e => e.Date <= date);

    public override void ValidateState() => Asserts.EnsureNotEmpty(UserId);
}
