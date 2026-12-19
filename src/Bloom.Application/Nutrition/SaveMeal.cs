using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The user's date: amounts left out are what they had in the weeks before it.</param>
/// <param name="MealId">Set to replace what an existing saved meal holds; its description stays unless given.</param>
public sealed record SaveMealInput(
    string Name, IReadOnlyList<IngredientRequest> Items, DateOnly Today, string? Description = null, Guid? MealId = null);

/// <param name="Meal">The saved meal; null when something was unclear, and then nothing was saved.</param>
public sealed record SaveMealOutput(SavedMealData? Meal, IReadOnlyList<UnclearItemData> Unclear);

/// <summary>
/// Saves a meal from foods named the way an assistant hears them (#290), through the food page's own saved-meal use
/// cases. An unclear name or amount returns the candidates and nothing is saved.
/// </summary>
public class SaveMeal(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<CreateSavedMealInput, CreateSavedMealOutput> create,
    IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput> update) : IUseCase<SaveMealInput, SaveMealOutput>
{
    public async Task<SaveMealOutput> Execute(SaveMealInput input, CancellationToken ct = default)
    {
        if (input.Items.Count == 0) throw new InvalidNutritionException("A meal needs at least one food.");
        var existing = input.MealId is { } id
            ? (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals.FirstOrDefault(m => m.Id == id)
                ?? throw new SavedMealNotFoundException($"Saved meal not found | Meal: {id}")
            : null;
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var usual = (await recentFoods.Execute(new GetRecentFoodsInput(input.Today), ct)).Foods.ToDictionary(r => r.Food.Id, r => r.Grams);

        var (found, unclear) = FoodNames.Ingredients(input.Items, foods, usual, recipes: true);
        if (unclear.Count > 0) return new SaveMealOutput(null, unclear);

        var meal = existing is null
            ? (await create.Execute(new CreateSavedMealInput(input.Name, input.Today,
                Foods: [.. found.Select(i => new SavedMealFood(i.Food.Id, i.Grams, i.ServingName, i.ServingCount))],
                Description: input.Description), ct)).Meal
            : (await update.Execute(new UpdateSavedMealInput(existing.Id, input.Name,
                [.. found.Select(i => new SavedMealLine(i.Food.Id, i.Grams, i.ServingName, i.ServingCount))],
                existing.Icon, input.Description ?? existing.Description), ct)).Meal;
        return new SaveMealOutput(meal, []);
    }
}
