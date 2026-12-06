using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

public sealed record GetWeeklyCheckInInput;

/// <param name="Enabled">False when Nutrition or Weekly check-in is switched off; then the rest is null.</param>
/// <param name="Goal">Null until a goal was set.</param>
/// <param name="CheckIn">The newest check-in that waits for an answer, if any.</param>
public sealed record GetWeeklyCheckInOutput(bool Enabled, NutritionGoalData? Goal, CheckInData? CheckIn);

/// <summary>Your nutrition goal and the check-in waiting for you (#111).</summary>
public class GetWeeklyCheckIn(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput>
{
    public async Task<GetWeeklyCheckInOutput> Execute(GetWeeklyCheckInInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (!CheckIns.IsOn(found.Value)) return new GetWeeklyCheckInOutput(false, null, null);

        var goal = await uow.Repo<INutritionGoalRepository>().ForUser(currentUser.UserId, ct);
        var pending = await uow.Repo<ICheckInRepository>().LatestPending(currentUser.UserId, ct);
        return new GetWeeklyCheckInOutput(true, goal?.ToData(), pending?.ToData());
    }
}
