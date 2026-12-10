using Bloom.Domain.Shared.DomainEvents;

namespace Bloom.Domain.Goals.DomainEvents;

/// <param name="achievedOn">The day of the data that reached the goal.</param>
public class GoalAchieved(GoalId goalId, DateOnly achievedOn) : BaseDomainEvent(nameof(GoalAchieved), nameof(Goal))
{
    public string GoalId { get; } = goalId.Value.ToString();
    public DateOnly AchievedOn { get; } = achievedOn;
}
