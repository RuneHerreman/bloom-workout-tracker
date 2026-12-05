using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>For an entry from a food: <paramref name="Grams"/> (and the portion); for a quick add: <paramref name="Nutrients"/> and <paramref name="Name"/>.</summary>
public sealed record UpdateFoodEntryInput(
    DateOnly Date,
    Guid EntryId,
    string Meal,
    decimal? Grams = null,
    string? ServingName = null,
    decimal? ServingCount = null,
    string? Name = null,
    NutrientsData? Nutrients = null);

public sealed record UpdateFoodEntryOutput(FoodEntryData Entry, FoodDayData Day);

/// <summary>Changes the amount or meal of a logged entry, or a quick add's totals. Uses the values it was logged with, not the food's current ones.</summary>
public class UpdateFoodEntry(IUnitOfWork uow, ICurrentUser currentUser, ILogger<UpdateFoodEntry> logger)
    : IUseCase<UpdateFoodEntryInput, UpdateFoodEntryOutput>
{
    public async Task<UpdateFoodEntryOutput> Execute(UpdateFoodEntryInput input, CancellationToken ct = default)
    {
        var meal = NutritionInput.Meal(input.Meal);
        var days = uow.Repo<IFoodDayRepository>();
        var (day, entryId) = await OwnEntry.Load(days, currentUser, input.Date, input.EntryId, ct);
        var current = day.Entries.First(e => e.Id == entryId);

        FoodEntry entry;
        if (current.IsQuickAdd)
        {
            if (input.Nutrients is not { } nutrients) throw new InvalidNutritionException("A quick add needs its calories and macros.");
            NutritionInput.QuickName(input.Name);
            entry = day.UpdateQuickAdd(entryId, meal, input.Name ?? current.Name, NutritionInput.Nutrients(nutrients, per100G: false));
        }
        else
        {
            if (input.Grams is not { } grams) throw new InvalidNutritionException("Say how much of the food you had.");
            NutritionInput.Grams(grams);
            entry = day.UpdateAmount(entryId, meal, grams, input.ServingName, input.ServingCount);
        }

        await days.Save(day);
        await uow.Do(ct);

        logger.LogInformation("Food entry updated | User: {UserId} - Date: {Date} - Entry: {EntryId}", currentUser.UserId, input.Date, entryId);
        return new UpdateFoodEntryOutput(entry.ToData(), day.ToData());
    }
}

internal static class OwnEntry
{
    public static async Task<(FoodDay Day, FoodEntryId EntryId)> Load(
        IFoodDayRepository days, ICurrentUser currentUser, DateOnly date, Guid entryId, CancellationToken ct)
    {
        var id = new FoodEntryId(entryId);
        var day = await days.OnDate(currentUser.UserId, date, ct);
        if (day is null || !day.HasEntry(id))
            throw new FoodEntryNotFoundException($"Food entry not found | User: {currentUser.UserId.Value} - Date: {date} - Entry: {entryId}");
        return (day, id);
    }
}
