using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Logs a saved meal or recipe (by <paramref name="Id"/> or <paramref name="Name"/>) on each of <paramref name="Dates"/>.</summary>
/// <param name="Time">The time of day it is eaten, local to <paramref name="UtcOffset"/>; left out, the usual time of a new entry.</param>
/// <param name="Servings">Of a recipe: how many servings (1 when left out).</param>
/// <param name="Grams">Of a recipe: how much, instead of servings.</param>
public sealed record LogMealOnDaysInput(
    IReadOnlyList<DateOnly> Dates, Guid? Id = null, string? Name = null, TimeOnly? Time = null, TimeSpan? UtcOffset = null,
    decimal? Servings = null, decimal? Grams = null);

/// <param name="Logged">What was logged; null when something was unclear, and then nothing was logged.</param>
public sealed record LogMealOnDaysOutput(string? Logged, IReadOnlyList<DateOnly> Dates, IReadOnlyList<UnclearItemData> Unclear);

/// <summary>
/// The assistant's 'plan': a saved meal or recipe logged on the days the user says (#290). No meal plan is stored;
/// each day simply gets the entries, with the foods' values as they are now.
/// </summary>
public class LogMealOnDays(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<LogSavedMealInput, LogSavedMealOutput> logMeal,
    IUseCase<LogFoodEntryInput, LogFoodEntryOutput> logFood) : IUseCase<LogMealOnDaysInput, LogMealOnDaysOutput>
{
    public const int MaxDays = 14;

    public async Task<LogMealOnDaysOutput> Execute(LogMealOnDaysInput input, CancellationToken ct = default)
    {
        var dates = input.Dates.Distinct().Order().ToList();
        if (dates.Count is 0 or > MaxDays) throw new InvalidNutritionException($"Give 1 to {MaxDays} days.");
        foreach (var date in dates) NutritionInput.FoodDate(date);
        if (input.Servings is <= 0 or > 20) throw new InvalidNutritionException("Servings are more than 0 and at most 20.");

        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var (picked, unclear) = MealParts.Pick(input.Id, input.Name, meals, foods);
        if (picked is null) return new LogMealOnDaysOutput(null, [], [unclear!]);

        Func<DateOnly, DateTime?, Task> log;
        if (picked.Meal is { } meal)
            log = (date, at) => logMeal.Execute(new LogSavedMealInput(meal.Id, date, LoggedAt: at), ct);
        else
        {
            var recipe = picked.Recipe!;
            var serving = recipe.Servings.FirstOrDefault(s => s.Name == Food.RecipeServingName);
            var count = input.Grams is null ? input.Servings ?? 1 : (decimal?)null;
            var grams = input.Grams ?? (serving is null ? null : Math.Round(serving.Grams * count!.Value, 1));
            if (grams is not { } amount)
                return new LogMealOnDaysOutput(null, [], [new UnclearItemData(recipe.Name, "This recipe has no servings; say how many grams.", [FoodNames.Candidate(recipe)])]);
            log = (date, at) => logFood.Execute(new LogFoodEntryInput(
                date, FoodId: recipe.Id, Grams: amount, ServingName: count is null ? null : serving!.Name, ServingCount: count, LoggedAt: at), ct);
        }

        foreach (var date in dates)
            await log(date, input.Time is { } time ? DateTime.SpecifyKind(date.ToDateTime(time) - (input.UtcOffset ?? TimeSpan.Zero), DateTimeKind.Utc) : null);
        return new LogMealOnDaysOutput(picked.Name, dates, []);
    }
}
