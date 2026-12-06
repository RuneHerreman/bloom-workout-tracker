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

    public UserId UserId { get; private set; }
    /// <summary>Oldest first, at most one per date.</summary>
    public IReadOnlyList<ExpenditureEstimate> Estimates => _estimates.AsReadOnly();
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

    /// <summary>The latest estimate on or before <paramref name="date"/>.</summary>
    public ExpenditureEstimate? On(DateOnly date) => _estimates.LastOrDefault(e => e.Date <= date);

    public override void ValidateState() => Asserts.EnsureNotEmpty(UserId);
}
