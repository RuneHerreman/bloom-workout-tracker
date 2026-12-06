using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct CheckInId(Guid Value) : IEntityId;

public enum CheckInStatus
{
    Pending,
    Accepted,
    Skipped,
}

/// <summary>
/// A weekly check-in (#111): new calorie and macro targets suggested from the expenditure estimate and the goal. At
/// most one per user and week (<see cref="WeekStart"/>). It waits until the user accepts it (as suggested or edited)
/// or skips it.
/// </summary>
public class CheckIn : AggregateRoot<CheckInId>
{
    public UserId UserId { get; private set; }
    /// <summary>The Monday of the check-in's week.</summary>
    public DateOnly WeekStart { get; private set; }
    public DateTime CreatedAt { get; private set; }
    /// <summary>The expenditure estimate the suggestion started from.</summary>
    public int ExpenditureKcal { get; private set; }
    /// <summary>The targets in effect when it ran; null when there were none.</summary>
    public int? PreviousKcal { get; private set; }
    public int Kcal { get; private set; }
    public int ProteinG { get; private set; }
    public int CarbsG { get; private set; }
    public int FatG { get; private set; }
    /// <summary>The goal would have gone below the safe minimum, so the minimum was used.</summary>
    public bool FloorApplied { get; private set; }
    /// <summary>The change from <see cref="PreviousKcal"/> was held to the weekly limit.</summary>
    public bool Limited { get; private set; }
    public CheckInStatus Status { get; private set; }
    public DateTime? ResolvedAt { get; private set; }

    private CheckIn() { }

    private CheckIn(CheckInId id, UserId userId, DateOnly weekStart, DateTime createdAt) : base(id)
    {
        UserId = userId;
        WeekStart = weekStart;
        CreatedAt = createdAt;
        Status = CheckInStatus.Pending;
    }

    public static DateOnly WeekOf(DateOnly date) => date.AddDays(-(((int)date.DayOfWeek + 6) % 7));

    public static CheckIn Create(UserId userId, DateOnly weekStart, DateTime now, CheckInSuggestion suggestion)
    {
        if (weekStart.DayOfWeek != DayOfWeek.Monday)
            throw new ArgumentException("A check-in's week starts on a Monday.", nameof(weekStart));
        var c = new CheckIn(EntityId.New<CheckInId>(), userId, weekStart, now);
        c.Apply(suggestion);
        return c;
    }

    /// <summary>Works the suggestion out again (the user asked for a fresh one). Only while it's pending.</summary>
    public void Refresh(CheckInSuggestion suggestion, DateTime now)
    {
        EnsurePending();
        Apply(suggestion);
        CreatedAt = now;
    }

    public void Accept(DateTime now)
    {
        EnsurePending();
        Status = CheckInStatus.Accepted;
        ResolvedAt = now;
    }

    public void Skip(DateTime now)
    {
        EnsurePending();
        Status = CheckInStatus.Skipped;
        ResolvedAt = now;
    }

    private void EnsurePending()
    {
        if (Status != CheckInStatus.Pending)
            throw new InvalidOperationException("This check-in was already answered.");
    }

    private void Apply(CheckInSuggestion s)
    {
        ExpenditureKcal = s.ExpenditureKcal;
        PreviousKcal = s.PreviousKcal;
        Kcal = s.Kcal;
        ProteinG = s.ProteinG;
        CarbsG = s.CarbsG;
        FatG = s.FatG;
        FloorApplied = s.FloorApplied;
        Limited = s.Limited;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureTrue(Enum.IsDefined(Status));
        if (!NutritionTargets.IsValid(Kcal, ProteinG, CarbsG, FatG))
            throw new ArgumentException("A check-in suggests valid targets.");
    }
}

/// <summary>What a check-in works out: the targets it suggests and why.</summary>
public sealed record CheckInSuggestion(
    int ExpenditureKcal, int? PreviousKcal, int Kcal, int ProteinG, int CarbsG, int FatG, bool FloorApplied, bool Limited);
