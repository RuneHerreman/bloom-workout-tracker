using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Goals;

namespace Bloom.Application.Goals;

public sealed record ArchiveGoalInput(Guid Id);

/// <summary>Puts a goal away: it stays in the list of archived goals, and nothing works on it anymore.</summary>
public class ArchiveGoal(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<ArchiveGoalInput>
{
    public async Task Execute(ArchiveGoalInput input, CancellationToken ct = default)
    {
        var goal = await uow.OwnGoal(currentUser, input.Id);
        goal.Archive(time.GetUtcNow().UtcDateTime);
        await uow.Save<IGoalRepository>(goal);
        await uow.Do(ct);
    }
}
