using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>Saves entries logged on <paramref name="Date"/> (all of them without <paramref name="EntryIds"/>) as a meal called <paramref name="Name"/>.</summary>
public sealed record CreateSavedMealInput(string Name, DateOnly Date, IReadOnlyList<Guid>? EntryIds = null);

public sealed record CreateSavedMealOutput(SavedMealData Meal);

/// <summary>Turns logged entries into a saved meal, to log the same foods again in one go.</summary>
public class CreateSavedMeal(IUnitOfWork uow, ICurrentUser currentUser, ILogger<CreateSavedMeal> logger)
    : IUseCase<CreateSavedMealInput, CreateSavedMealOutput>
{
    public async Task<CreateSavedMealOutput> Execute(CreateSavedMealInput input, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(input.Name)) throw new InvalidNutritionException("A saved meal needs a name.");
        if (input.Name.Trim().Length > SavedMeal.MaxNameLength)
            throw new InvalidNutritionException($"A saved meal's name is at most {SavedMeal.MaxNameLength} characters.");

        var day = await uow.Repo<IFoodDayRepository>().OnDate(currentUser.UserId, input.Date, ct);
        var items = NutritionInput.Picked(day, input.EntryIds).Select(MealItem.From).ToList();
        if (items.Count == 0) throw new InvalidNutritionException("Log something first, then save it.");
        if (items.Count > SavedMeal.MaxItems)
            throw new InvalidNutritionException($"A saved meal holds at most {SavedMeal.MaxItems} foods.");

        var saved = SavedMeal.Create(currentUser.UserId, input.Name, items);
        await uow.Repo<ISavedMealRepository>().Save(saved);
        await uow.Do(ct);

        logger.LogInformation("Saved meal created | User: {UserId} - Meal: {SavedMealId}", currentUser.UserId, saved.Id);
        return new CreateSavedMealOutput(saved.ToData());
    }
}
