using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Injuries;

namespace Bloom.Application.Injuries;

public sealed record DeleteInjuryInput(Guid Id);

/// <summary>Forgets an injury, as if it was never marked (#396).</summary>
public class DeleteInjury(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteInjuryInput>
{
    public async Task Execute(DeleteInjuryInput input, CancellationToken ct = default)
    {
        await uow.Repo<IInjuryRepository>().Remove(await uow.OwnInjury(currentUser, input.Id));
        await uow.Do(ct);
    }
}
