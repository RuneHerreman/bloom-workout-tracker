using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Goals;

namespace Bloom.Application.Goals;

public sealed record ExtendGoalInput(Guid Id, DateOnly Deadline, DateOnly Today);

/// <summary>Gives a goal a later deadline.</summary>
public class ExtendGoal(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<ExtendGoalInput>
{
    public async Task Execute(ExtendGoalInput input, CancellationToken ct = default)
    {
        GoalAccess.EnsureToday(input.Today, time);
        var goal = await uow.OwnGoal(currentUser, input.Id);
        GoalAccess.Checked(() => { goal.Extend(input.Deadline, input.Today); return goal; });
        await uow.Save<IGoalRepository>(goal);
        await uow.Do(ct);
    }
}
