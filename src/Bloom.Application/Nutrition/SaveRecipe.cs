using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The user's date: amounts left out are what they had in the weeks before it.</param>
/// <param name="RecipeId">Set to replace what an existing recipe is made of; its texts stay unless given.</param>
public sealed record SaveRecipeInput(
    string Name, IReadOnlyList<IngredientRequest> Ingredients, DateOnly Today, int? Servings = null, decimal? CookedGrams = null,
    string? Description = null, IReadOnlyList<string>? Steps = null, Guid? RecipeId = null);

/// <param name="Recipe">The saved recipe; null when something was unclear, and then nothing was saved.</param>
/// <param name="PerServing">One serving's values, when it makes servings.</param>
public sealed record SaveRecipeOutput(FoodData? Recipe, NutrientsData? PerServing, IReadOnlyList<UnclearItemData> Unclear);

/// <summary>
/// Saves a recipe from ingredients named the way an assistant hears them (#290), through the recipe editor's own use
/// cases. Everything is worked out first: an unclear name or amount returns the candidates and nothing is saved.
/// </summary>
public class SaveRecipe(
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<CreateRecipeInput, CreateRecipeOutput> create,
    IUseCase<UpdateRecipeInput, UpdateRecipeOutput> update) : IUseCase<SaveRecipeInput, SaveRecipeOutput>
{
    public async Task<SaveRecipeOutput> Execute(SaveRecipeInput input, CancellationToken ct = default)
    {
        if (input.Ingredients.Count == 0) throw new InvalidNutritionException("Add at least one ingredient.");
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;
        var existing = input.RecipeId is { } id
            ? foods.FirstOrDefault(f => f.Id == id && f.Recipe is not null) ?? throw new FoodNotFoundException($"Recipe not found | Food: {id}")
            : null;
        var usual = (await recentFoods.Execute(new GetRecentFoodsInput(input.Today), ct)).Foods.ToDictionary(r => r.Food.Id, r => r.Grams);

        var (found, unclear) = FoodNames.Ingredients(input.Ingredients, foods, usual, recipes: false);
        if (unclear.Count > 0) return new SaveRecipeOutput(null, null, unclear);

        var ingredients = found.Select(i => new RecipeIngredientInput(i.Food.Id, i.Grams, i.ServingName, i.ServingCount)).ToList();
        var recipe = existing is null
            ? (await create.Execute(new CreateRecipeInput(input.Name, ingredients, input.CookedGrams, input.Servings, input.Description, input.Steps), ct)).Food
            : (await update.Execute(new UpdateRecipeInput(
                existing.Id, input.Name, ingredients, input.CookedGrams, input.Servings,
                input.Description ?? existing.Recipe!.Description, input.Steps ?? existing.Recipe!.Steps, existing.Icon), ct)).Food;
        return new SaveRecipeOutput(recipe, MealParts.PerServing(recipe), []);
    }
}
