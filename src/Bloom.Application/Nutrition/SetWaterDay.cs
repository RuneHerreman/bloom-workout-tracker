using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <param name="Ml">The day's new total.</param>
public sealed record SetWaterDayInput(DateOnly Date, int Ml);

public sealed record SetWaterDayOutput(DateOnly Date, int Ml);

public class SetWaterDay(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetWaterDayInput, SetWaterDayOutput>
{
    public async Task<SetWaterDayOutput> Execute(SetWaterDayInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var days = uow.Repo<IWaterDayRepository>();
        var day = await days.OnDate(currentUser.UserId, input.Date, ct) ?? WaterDay.Create(currentUser.UserId, input.Date);
        day.SetTotal(input.Ml);
        await days.Save(day);
        await uow.Do(ct);

        return new SetWaterDayOutput(day.Date, day.Ml);
    }
}
