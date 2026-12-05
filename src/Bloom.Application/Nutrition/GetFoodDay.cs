using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record GetFoodDayInput(DateOnly Date);

public sealed record GetFoodDayOutput(FoodDayData Day);

/// <summary>What you logged on a day, with its totals. A day without entries comes back empty, not as 404.</summary>
public class GetFoodDay(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetFoodDayInput, GetFoodDayOutput>
{
    public async Task<GetFoodDayOutput> Execute(GetFoodDayInput input, CancellationToken ct = default)
    {
        var day = await uow.Repo<IFoodDayRepository>().OnDate(currentUser.UserId, input.Date, ct);
        return new GetFoodDayOutput(day?.ToData() ?? NutritionMapping.EmptyDay(input.Date));
    }
}
