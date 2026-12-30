using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.SickDays;

public readonly record struct SickPeriodId(Guid Value) : IEntityId;

/// <summary>
/// The days someone was sick (#395): on or off, without levels or symptoms. A person's periods never overlap; that takes
/// all of them, so whoever saves one checks it with <see cref="Overlaps"/>.
/// </summary>
public class SickPeriod : AggregateRoot<SickPeriodId>
{
    public UserId UserId { get; private set; }
    /// <summary>The first sick day.</summary>
    public DateOnly StartDate { get; private set; }
    /// <summary>The last sick day; null = still going.</summary>
    public DateOnly? EndDate { get; private set; }

    private SickPeriod() { }

    private SickPeriod(SickPeriodId id, UserId userId) : base(id) => UserId = userId;

    public static SickPeriod Create(UserId userId, DateOnly start, DateOnly? end)
    {
        var period = new SickPeriod(EntityId.New<SickPeriodId>(), userId);
        period.Change(start, end);
        return period;
    }

    public void Change(DateOnly start, DateOnly? end)
    {
        StartDate = start;
        EndDate = end;
        ValidateState();
    }

    /// <summary>Whether any day in [<paramref name="from"/>, <paramref name="to"/>] is a sick day; a period still going has no last one.</summary>
    public bool Touches(DateOnly from, DateOnly to) => StartDate <= to && !(EndDate < from);

    public bool Overlaps(SickPeriod other) => Touches(other.StartDate, other.EndDate ?? DateOnly.MaxValue);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (EndDate < StartDate) throw new ArgumentException("The last sick day can't be before the first.");
    }
}
