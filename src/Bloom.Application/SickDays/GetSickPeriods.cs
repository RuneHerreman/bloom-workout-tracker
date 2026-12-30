using Bloom.Application.Contracts.Ports;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.SickDays;

public sealed record GetSickPeriodsInput;

/// <param name="Periods">The latest first; empty when Sick days are switched off.</param>
public sealed record GetSickPeriodsOutput(IReadOnlyList<SickPeriodData> Periods);

/// <summary>Every period the user was sick (#395).</summary>
public class GetSickPeriods(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetSickPeriodsInput, GetSickPeriodsOutput>
{
    public async Task<GetSickPeriodsOutput> Execute(GetSickPeriodsInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (!user.Value.Preferences.SickDaysModule) return new GetSickPeriodsOutput([]);
        return new GetSickPeriodsOutput([.. (await uow.Repo<ISickPeriodRepository>().ForUser(user.Value.Id, ct)).Select(p => p.ToData())]);
    }
}
