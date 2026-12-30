using Bloom.Application.Contracts.Ports;
using Bloom.Domain.SickDays;

namespace Bloom.Application.SickDays;

/// <param name="Id">Null adds one.</param>
/// <param name="End">The last sick day; null = still going.</param>
public sealed record SaveSickPeriodInput(Guid? Id, DateOnly Start, DateOnly? End);

public sealed record SaveSickPeriodOutput(SickPeriodData Period);

/// <summary>Adds or changes a sick period (#395). It's only a fact about those days: the program is left alone.</summary>
public class SaveSickPeriod(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<SaveSickPeriodInput, SaveSickPeriodOutput>
{
    public async Task<SaveSickPeriodOutput> Execute(SaveSickPeriodInput input, CancellationToken ct = default)
    {
        SickPeriod period;
        if (input.Id is { } id)
        {
            period = await uow.OwnSickPeriod(currentUser, id);
            SickPeriodAccess.Checked(() => { period.Change(input.Start, input.End); return period; });
        }
        else
        {
            var user = await uow.UserWithSickDays(currentUser);
            period = SickPeriodAccess.Checked(() => SickPeriod.Create(user.Id, input.Start, input.End));
        }
        await uow.SaveChecked(period, time, ct);
        await uow.Do(ct);
        return new SaveSickPeriodOutput(period.ToData());
    }
}
