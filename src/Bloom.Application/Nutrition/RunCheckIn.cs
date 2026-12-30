using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date: the check-in's week and the data it uses run up to it.</param>
public sealed record RunCheckInInput(DateOnly Today);

public sealed record RunCheckInOutput(CheckInData CheckIn);

/// <summary>
/// "Check in now" (#111): works out this week's check-in right away (after setting a goal, say) instead of waiting for
/// the weekday. A pending one is worked out again; one already answered this week is returned as it is.
/// </summary>
public class RunCheckIn(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time) : IUseCase<RunCheckInInput, RunCheckInOutput>
{
    public async Task<RunCheckInOutput> Execute(RunCheckInInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        CheckIns.EnsureOn(user);

        var goal = await uow.Repo<INutritionGoalRepository>().ForUser(user.Id, ct)
                   ?? throw new CheckInConflictException("Set a goal first.");
        var (checkIn, _) = await CheckIns.Prepare(uow, user, goal, input.Today, time.GetUtcNow().UtcDateTime, refresh: true, ct);
        if (checkIn is null) throw new CheckInConflictException("Add your weight, height and date of birth first.");
        await uow.Do(ct);
        return new RunCheckInOutput(checkIn.ToData());
    }
}
