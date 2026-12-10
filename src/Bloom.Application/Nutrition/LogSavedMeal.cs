using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="ClientId">Made up by the client; sending the same id again logs nothing twice.</param>
public sealed record LogSavedMealInput(Guid SavedMealId, DateOnly Date, Guid? ClientId = null, DateTime? LoggedAt = null);

/// <param name="Entries">One entry per food in the saved meal, each editable on its own.</param>
public sealed record LogSavedMealOutput(IReadOnlyList<FoodEntryData> Entries, FoodDayData Day);

/// <summary>Logs every food of a saved meal as its own entry, with the foods' current values.</summary>
public class LogSavedMeal(IUnitOfWork uow, ICurrentUser currentUser, ILogger<LogSavedMeal> logger)
    : IUseCase<LogSavedMealInput, LogSavedMealOutput>
{
    public async Task<LogSavedMealOutput> Execute(LogSavedMealInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var userId = currentUser.UserId;

        var saved = await OwnSavedMeal.Load(uow.Repo<ISavedMealRepository>(), currentUser, input.SavedMealId);
        var foods = await FoodLogging.CurrentFoods(uow.Repo<IFoodRepository>(), userId, saved.Items.Select(i => i.FoodId), ct);

        var days = uow.Repo<IFoodDayRepository>();
        var day = await days.OnDate(userId, input.Date, ct) ?? FoodDay.Create(userId, input.Date);
        var at = NutritionInput.LoggedAt(day, input.LoggedAt);
        var logged = FoodLogging.LogItems(day, input.ClientId, saved.Items, foods, _ => at);

        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);

        logger.LogInformation("Saved meal logged | User: {UserId} - Meal: {SavedMealId} - Date: {Date}", userId, saved.Id, input.Date);
        return new LogSavedMealOutput(logged.Select(e => e.ToData()).ToList(), day.ToData());
    }
}
