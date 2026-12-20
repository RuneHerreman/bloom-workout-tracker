using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioSessions;

namespace Bloom.Application.CardioSessions;

public sealed record DeleteCardioSessionInput(Guid Id);

public sealed record DeleteCardioSessionOutput;

/// <summary>Removes one of your cardio sessions.</summary>
public class DeleteCardioSession(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteCardioSessionInput, DeleteCardioSessionOutput>
{
    public async Task<DeleteCardioSessionOutput> Execute(DeleteCardioSessionInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioSessionRepository>();
        await repo.Remove(await repo.Own(currentUser.UserId, input.Id));
        await uow.Do(ct);
        return new DeleteCardioSessionOutput();
    }
}
