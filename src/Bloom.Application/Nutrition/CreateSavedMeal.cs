using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record SavedMealFood(Guid FoodId, decimal Grams, string? ServingName = null, decimal? ServingCount = null);

/// <summary>Saves entries logged on <paramref name="Date"/> (all of them without <paramref name="EntryIds"/>) as a meal called <paramref name="Name"/>.</summary>
/// <param name="Foods">Save these amounts of your foods instead (a usual meal, #180); the day's entries are then not read.</param>
/// <param name="Icon">The meal's picture (an icon name); null shows its first food's.</param>
public sealed record CreateSavedMealInput(
    string Name, DateOnly Date, IReadOnlyList<Guid>? EntryIds = null, IReadOnlyList<SavedMealFood>? Foods = null, string? Icon = null,
    string? Description = null);

public sealed record CreateSavedMealOutput(SavedMealData Meal);

/// <summary>Turns logged entries (or a usual meal) into a saved meal, to log the same foods again in one go.</summary>
public class CreateSavedMeal(IUnitOfWork uow, ICurrentUser currentUser, ILogger<CreateSavedMeal> logger)
    : IUseCase<CreateSavedMealInput, CreateSavedMealOutput>
{
    public async Task<CreateSavedMealOutput> Execute(CreateSavedMealInput input, CancellationToken ct = default)
    {
        SavedMealInput.Texts(input.Name, input.Description, input.Icon);

        var items = input.Foods is { } picked
            ? await FromFoods(picked, ct)
            : NutritionInput.Picked(await uow.Repo<IFoodDayRepository>().OnDate(currentUser.UserId, input.Date, ct), input.EntryIds)
                .Select(MealItem.From).ToList();
        if (items.Count == 0) throw new InvalidNutritionException("Log something first, then save it.");
        SavedMealInput.Count(items.Count);

        var saved = SavedMeal.Create(currentUser.UserId, input.Name, items, input.Icon, input.Description);
        await uow.Repo<ISavedMealRepository>().Save(saved);
        await uow.Do(ct);

        logger.LogInformation("Saved meal created | User: {UserId} - Meal: {SavedMealId}", currentUser.UserId, saved.Id);
        return new CreateSavedMealOutput(saved.ToData());
    }

    private async Task<List<MealItem>> FromFoods(IReadOnlyList<SavedMealFood> picked, CancellationToken ct)
    {
        foreach (var p in picked) SavedMealInput.Amount(p.Grams, p.ServingName);
        var foods = (await uow.Repo<IFoodRepository>().WithIds(currentUser.UserId, picked.Select(p => new FoodId(p.FoodId)).ToList(), ct))
            .ToDictionary(f => f.Id.Value);
        if (picked.Any(p => !foods.ContainsKey(p.FoodId))) throw new InvalidNutritionException("One of these foods no longer exists.");
        return picked.Select(p => MealItem.Of(foods[p.FoodId], p.Grams, p.ServingName, p.ServingCount)).ToList();
    }
}

internal static class SavedMealInput
{
    public static void Texts(string name, string? description, string? icon)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new InvalidNutritionException("A saved meal needs a name.");
        if (name.Trim().Length > SavedMeal.MaxNameLength)
            throw new InvalidNutritionException($"A saved meal's name is at most {SavedMeal.MaxNameLength} characters.");
        if (description?.Trim().Length > SavedMeal.MaxDescriptionLength)
            throw new InvalidNutritionException($"A description is at most {SavedMeal.MaxDescriptionLength} characters.");
        if (icon?.Trim().Length > Food.MaxIconLength) throw new InvalidNutritionException("That icon name is too long.");
    }

    public static void Amount(decimal grams, string? servingName)
    {
        if (grams is <= 0 or > 10_000) throw new InvalidNutritionException("An amount is between 0 and 10 000 grams.");
        if (servingName?.Length > ServingSize.MaxNameLength) throw new InvalidNutritionException("That portion name is too long.");
    }

    public static void Count(int items)
    {
        if (items == 0) throw new InvalidNutritionException("A meal needs at least one food.");
        if (items > SavedMeal.MaxItems)
            throw new InvalidNutritionException($"A saved meal holds at most {SavedMeal.MaxItems} foods.");
    }
}
