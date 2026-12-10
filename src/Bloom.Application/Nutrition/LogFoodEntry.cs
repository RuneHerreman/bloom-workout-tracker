using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Either a food and an amount (<paramref name="FoodId"/> + <paramref name="Grams"/>), or a quick add
/// (<paramref name="Nutrients"/>, optionally <paramref name="Name"/>).
/// </summary>
/// <param name="ClientId">Made up by the client; sending the same id again returns the entry already logged.</param>
/// <param name="ServingName">The portion it was entered in, only to show it the same way again.</param>
/// <param name="LoggedAt">When it was eaten (the timeline's hour); now when left out.</param>
public sealed record LogFoodEntryInput(
    DateOnly Date,
    Guid? ClientId = null,
    Guid? FoodId = null,
    decimal? Grams = null,
    string? ServingName = null,
    decimal? ServingCount = null,
    string? Name = null,
    NutrientsData? Nutrients = null,
    DateTime? LoggedAt = null);

public sealed record LogFoodEntryOutput(FoodEntryData Entry, FoodDayData Day);

/// <summary>
/// Logs something eaten on a day; the day is created by its first entry. A repeated client id is the same entry,
/// so an offline save replayed twice is logged once.
/// </summary>
public class LogFoodEntry(IUnitOfWork uow, ICurrentUser currentUser, ILogger<LogFoodEntry> logger)
    : IUseCase<LogFoodEntryInput, LogFoodEntryOutput>
{
    public async Task<LogFoodEntryOutput> Execute(LogFoodEntryInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var userId = currentUser.UserId;

        var days = uow.Repo<IFoodDayRepository>();
        var day = await days.OnDate(userId, input.Date, ct) ?? FoodDay.Create(userId, input.Date);
        var at = NutritionInput.LoggedAt(day, input.LoggedAt);

        FoodEntry entry;
        if (input.FoodId is { } foodId)
        {
            if (input.Grams is not { } grams) throw new InvalidNutritionException("Say how much of the food you had.");
            NutritionInput.Grams(grams);
            var foods = uow.Repo<IFoodRepository>();
            var food = await OwnFood.Load(foods, currentUser, foodId);
            await FoodLogging.Refresh(foods, food, ct);
            entry = day.LogFood(input.ClientId, food, grams, input.ServingName, input.ServingCount, at);
        }
        else if (input.Nutrients is { } nutrients)
        {
            NutritionInput.QuickName(input.Name);
            entry = day.QuickAdd(input.ClientId, input.Name ?? "", NutritionInput.Nutrients(nutrients, per100G: false), at);
        }
        else
        {
            throw new InvalidNutritionException("Log a food with an amount, or calories and macros for a quick add.");
        }

        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);

        logger.LogInformation("Food entry logged | User: {UserId} - Date: {Date} - Entry: {EntryId}", userId, input.Date, entry.Id);
        return new LogFoodEntryOutput(entry.ToData(), day.ToData());
    }
}
