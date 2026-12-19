using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

public sealed record GetWaterDayInput(DateOnly Date);

/// <param name="Ml">What was drunk that day.</param>
/// <param name="GoalMl">The daily goal from the settings.</param>
public sealed record WaterDayData(DateOnly Date, int Ml, int GoalMl);

/// <param name="Water">Null when Nutrition or Water tracking is off.</param>
public sealed record GetWaterDayOutput(WaterDayData? Water);

public class GetWaterDay(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetWaterDayInput, GetWaterDayOutput>
{
    public async Task<GetWaterDayOutput> Execute(GetWaterDayInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var prefs = found.Value.Preferences;
        if (!prefs.NutritionModule || !prefs.WaterTracking) return new GetWaterDayOutput(null);

        // Water logged as Water entries, plus a total set before water became a food (the old water card), which stays.
        var logged = await uow.Repo<IFoodDayRepository>().OnDate(currentUser.UserId, input.Date, ct);
        var legacy = await uow.Repo<IWaterDayRepository>().OnDate(currentUser.UserId, input.Date, ct);
        return new GetWaterDayOutput(new WaterDayData(input.Date, (logged?.WaterMl ?? 0) + (legacy?.Ml ?? 0), prefs.WaterGoalMl));
    }
}
