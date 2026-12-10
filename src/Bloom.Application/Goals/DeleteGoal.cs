using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Goals;

namespace Bloom.Application.Goals;

public sealed record DeleteGoalInput(Guid Id);

/// <summary>Deletes a goal for good; what was logged toward it stays.</summary>
public class DeleteGoal(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteGoalInput>
{
    public async Task Execute(DeleteGoalInput input, CancellationToken ct = default)
    {
        var goal = await uow.OwnGoal(currentUser, input.Id);
        await uow.Repo<IGoalRepository>().Remove(goal);
        await uow.Do(ct);
    }
}
