using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Status">Complete, or Incomplete when not everything eaten was logged.</param>
public sealed record SetFoodDayStatusInput(DateOnly Date, string Status);

public sealed record SetFoodDayStatusOutput(FoodDayData Day);

/// <summary>
/// Marks a day complete or incomplete. Incomplete days are left out of anything that learns from intake.
/// Marking a day with no entries complete is how a fasting day is recorded.
/// </summary>
public class SetFoodDayStatus(IUnitOfWork uow, ICurrentUser currentUser, ILogger<SetFoodDayStatus> logger)
    : IUseCase<SetFoodDayStatusInput, SetFoodDayStatusOutput>
{
    public async Task<SetFoodDayStatusOutput> Execute(SetFoodDayStatusInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var status = NutritionInput.Status(input.Status);
        var days = uow.Repo<IFoodDayRepository>();
        var day = await days.OnDate(currentUser.UserId, input.Date, ct) ?? FoodDay.Create(currentUser.UserId, input.Date);
        day.SetStatus(status);
        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, currentUser.UserId, ct);
        await uow.Do(ct);

        logger.LogInformation("Food day marked {Status} | User: {UserId} - Date: {Date}", status, currentUser.UserId, input.Date);
        return new SetFoodDayStatusOutput(day.ToData());
    }
}
