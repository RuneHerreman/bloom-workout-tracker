using Bloom.Application.Contracts.Ports;
using Bloom.Domain.SickDays;

namespace Bloom.Application.SickDays;

public sealed record DeleteSickPeriodInput(Guid Id);

/// <summary>Forgets a sick period: those days count again. Workouts skipped for it stay skipped (#395).</summary>
public class DeleteSickPeriod(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteSickPeriodInput>
{
    public async Task Execute(DeleteSickPeriodInput input, CancellationToken ct = default)
    {
        await uow.Repo<ISickPeriodRepository>().Remove(await uow.OwnSickPeriod(currentUser, input.Id));
        await uow.Do(ct);
    }
}
