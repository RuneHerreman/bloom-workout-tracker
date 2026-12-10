using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Goals;

namespace Bloom.Application.Goals;

public sealed record MarkGoalSeenInput(Guid Id);

/// <summary>The user has seen that a goal is reached, so it isn't announced again.</summary>
public class MarkGoalSeen(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<MarkGoalSeenInput>
{
    public async Task Execute(MarkGoalSeenInput input, CancellationToken ct = default)
    {
        var goal = await uow.OwnGoal(currentUser, input.Id);
        goal.MarkAchievementSeen();
        await uow.Save<IGoalRepository>(goal);
        await uow.Do(ct);
    }
}
