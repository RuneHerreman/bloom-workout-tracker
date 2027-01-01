using Bloom.Domain.Goals.DomainEvents;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Goals;

public readonly record struct GoalId(Guid Value) : IEntityId;

public enum GoalStatus
{
    Active,
    Achieved,
    /// <summary>The deadline passed and it wasn't reached: extend or archive it.</summary>
    Missed,
    Archived,
}

/// <summary>
/// Something someone works toward (#80), with where they started and an optional deadline. Not the nutrition goal
/// (<see cref="Nutrition.NutritionGoal"/>), which sets how fast to lose or gain and drives the calorie targets.
/// </summary>
public class Goal : AggregateRoot<GoalId>
{
    public const int MaxYears = 10;

    public UserId UserId { get; private set; }
    public GoalTarget Target { get; private set; } = null!; // set by EF or the factory
    /// <summary>Data from this day on counts toward the goal.</summary>
    public DateOnly StartDate { get; private set; }
    /// <summary>Where they were on <see cref="StartDate"/>, in the target's unit; null when there was nothing to go by.</summary>
    public decimal? StartValue { get; private set; }
    /// <summary>The last day that counts; null = no deadline.</summary>
    public DateOnly? Deadline { get; private set; }
    /// <summary>The day of the data that reached it.</summary>
    public DateOnly? AchievedOn { get; private set; }
    /// <summary>The user has seen that it's reached.</summary>
    public bool AchievementSeen { get; private set; }
    public DateTime? ArchivedAt { get; private set; }
    public DateTime CreatedAt { get; private set; }

    private Goal() { }

    private Goal(GoalId id, UserId userId, GoalTarget target, DateOnly startDate, decimal? startValue, DateOnly? deadline) : base(id)
    {
        UserId = userId;
        Target = target;
        StartDate = startDate;
        StartValue = startValue is { } v ? Math.Round(v, 2, MidpointRounding.AwayFromZero) : null;
        Deadline = deadline;
        CreatedAt = DateTime.UtcNow;
    }

    public static Goal Create(UserId userId, GoalTarget target, DateOnly startDate, decimal? startValue = null, DateOnly? deadline = null)
    {
        var goal = new Goal(EntityId.New<GoalId>(), userId, target, startDate, startValue, deadline);
        goal.ValidateState();
        if (goal.StartValue is { } start && (target.IsBody ? start == target.Value : goal.IsMetBy(start)))
            throw new ArgumentException("You're already there; aim a bit further.");
        return goal;
    }

    /// <summary>A smaller number is better: a faster time, or a body weight or fat below where they started.</summary>
    public bool LowerIsBetter => Target.Kind == GoalKind.CardioTime || (Target.IsBody && StartValue > Target.Value);

    public bool IsMetBy(decimal value) => LowerIsBetter ? value <= Target.Value : value >= Target.Value;

    public GoalStatus StatusOn(DateOnly today) =>
        ArchivedAt is not null ? GoalStatus.Archived
        : AchievedOn is not null ? GoalStatus.Achieved
        : Deadline < today ? GoalStatus.Missed
        : GoalStatus.Active;

    /// <summary>
    /// Follows the data: reached on a day, or (null) not reached, also when it was before and that data turned out
    /// wrong. Returns whether anything changed. An archived goal is left as it is.
    /// </summary>
    public bool SetReached(DateOnly? on)
    {
        if (ArchivedAt is not null || on == AchievedOn) return false;
        var first = AchievedOn is null;
        AchievedOn = on;
        if (on is { } day && first) RaiseDomainEvent(new GoalAchieved(Id, day));
        if (on is null) AchievementSeen = false;
        return true;
    }

    public void MarkAchievementSeen()
    {
        if (AchievedOn is not null) AchievementSeen = true;
    }

    /// <summary>Gives it more time.</summary>
    public void Extend(DateOnly deadline, DateOnly today)
    {
        if (StatusOn(today) is GoalStatus.Achieved or GoalStatus.Archived) throw new ArgumentException("This goal is finished.");
        if (deadline <= today || deadline <= Deadline) throw new ArgumentException("Pick a later date.");
        Deadline = deadline;
        ValidateState();
    }

    /// <summary>The race it was set for moved, to an earlier or later day. A finished goal stays as it was.</summary>
    public void FollowRace(DateOnly raceDate)
    {
        if (AchievedOn is not null || ArchivedAt is not null || raceDate <= StartDate) return;
        Deadline = raceDate;
        ValidateState();
    }

    public void Archive(DateTime now) => ArchivedAt ??= now;

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Target);
        if (Deadline is not { } deadline) return;
        if (deadline <= StartDate) throw new ArgumentException("The deadline must be after today.");
        if (deadline > StartDate.AddYears(MaxYears)) throw new ArgumentException($"The deadline can be at most {MaxYears} years away.");
    }
}
