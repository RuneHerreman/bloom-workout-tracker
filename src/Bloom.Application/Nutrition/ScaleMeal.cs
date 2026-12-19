using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Scales a saved meal or recipe (by <paramref name="Id"/> or <paramref name="Name"/>).</summary>
/// <param name="Factor">What every amount is multiplied by.</param>
/// <param name="Servings">A recipe made for this many servings instead ('for 2 instead of 4'): its servings stay the same size.</param>
public sealed record ScaleMealInput(Guid? Id = null, string? Name = null, decimal? Factor = null, int? Servings = null);

/// <param name="Kept">Lines that were left as they were (quick adds, foods deleted since).</param>
/// <param name="Unclear">Set when the meal meant isn't clear; then nothing changed.</param>
public sealed record ScaleMealOutput(
    SavedMealData? Meal, FoodData? Recipe, NutrientsData? PerServing, decimal Factor, IReadOnlyList<string> Kept,
    IReadOnlyList<UnclearItemData> Unclear);

/// <summary>Makes more or less of a saved meal or recipe (#290). Entries already logged from it keep their values.</summary>
public class ScaleMeal(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<UpdateRecipeInput, UpdateRecipeOutput> updateRecipe,
    IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput> updateMeal) : IUseCase<ScaleMealInput, ScaleMealOutput>
{
    public const decimal MaxFactor = 10;

    public async Task<ScaleMealOutput> Execute(ScaleMealInput input, CancellationToken ct = default)
    {
        if ((input.Factor is null) == (input.Servings is null)) throw new InvalidNutritionException("Give a factor or a number of servings.");
        if (input.Factor is { } f && (f <= 0 || f > MaxFactor)) throw new InvalidNutritionException($"A factor is more than 0 and at most {MaxFactor}.");
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var (picked, unclear) = MealParts.Pick(input.Id, input.Name, meals, foods);
        if (picked is null) return new ScaleMealOutput(null, null, null, 0, [], [unclear!]);

        if (picked.Recipe is { Recipe: { } recipe } food)
        {
            var (factor, servings) = Recipe(recipe, input);
            var ingredients = recipe.Ingredients.Select(i =>
                new RecipeIngredientInput(i.FoodId, Math.Round(i.Grams * factor, 1), i.ServingName, Count(i.ServingCount, factor)));
            var scaled = (await updateRecipe.Execute(MealParts.Recipe(food, ingredients, recipe.CookedGrams is { } cooked ? Math.Round(cooked * factor, 1) : null, servings), ct)).Food;
            return new ScaleMealOutput(null, scaled, MealParts.PerServing(scaled), factor, [], []);
        }

        if (input.Factor is not { } by) throw new InvalidNutritionException("A saved meal has no servings; give a factor.");
        var lines = MealParts.Lines(picked, foods);
        var meal = (await updateMeal.Execute(MealParts.Meal(picked.Meal!, lines.Select(l => l.Editable
            ? new SavedMealLine(l.FoodId, Math.Round((decimal)l.Grams * by, 1), l.ServingName, Count(l.ServingCount, by))
            : new SavedMealLine(Keep: l.Place))), ct)).Meal;
        return new ScaleMealOutput(meal, null, null, by, [.. lines.Where(l => !l.Editable).Select(l => l.Name)], []);
    }

    private static decimal? Count(decimal? count, decimal factor) => count is { } c ? Math.Round(c * factor, 2) : null;

    /// <summary>A number of servings sets the factor; a factor scales the servings too when they stay whole.</summary>
    private static (decimal Factor, int? Servings) Recipe(RecipeData recipe, ScaleMealInput input)
    {
        if (input.Servings is { } wanted)
        {
            if (recipe.Servings is not { } now) throw new InvalidNutritionException("This recipe doesn't say how many servings it makes; give a factor.");
            return ((decimal)wanted / now, wanted);
        }
        var factor = input.Factor!.Value;
        var servings = recipe.Servings * factor;
        return (factor, servings is { } s && s == Math.Round(s) ? (int)s : recipe.Servings);
    }
}
