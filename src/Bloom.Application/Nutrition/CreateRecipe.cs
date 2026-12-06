using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record RecipeIngredientInput(Guid FoodId, decimal Grams);

/// <param name="CookedGrams">The weight once made; leave it out to use the ingredients' weight together.</param>
/// <param name="Servings">How many servings it makes, to log it by the serving.</param>
public sealed record CreateRecipeInput(string Name, IReadOnlyList<RecipeIngredientInput> Ingredients, decimal? CookedGrams = null, int? Servings = null);

public sealed record CreateRecipeOutput(FoodData Food);

/// <summary>Adds a recipe to your foods: its values per 100 g come from the ingredients and its weight.</summary>
public class CreateRecipe(IUnitOfWork uow, ICurrentUser currentUser, ILogger<CreateRecipe> logger)
    : IUseCase<CreateRecipeInput, CreateRecipeOutput>
{
    public async Task<CreateRecipeOutput> Execute(CreateRecipeInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IFoodRepository>();
        var ingredients = await RecipeInput.Ingredients(repo, currentUser, input.Name, input.Ingredients, input.CookedGrams, input.Servings, null, ct);

        var recipe = Food.CreateRecipe(currentUser.UserId, input.Name, ingredients, input.CookedGrams, input.Servings);
        await repo.Save(recipe);
        await uow.Do(ct);

        logger.LogInformation("Recipe created | User: {UserId} - Food: {FoodId}", currentUser.UserId, recipe.Id);
        return new CreateRecipeOutput(recipe.ToData());
    }
}

internal static class RecipeInput
{
    /// <summary>Checks a recipe as sent and returns its ingredients, so a bad recipe is a 400 with a reason.</summary>
    public static async Task<List<RecipeIngredient>> Ingredients(
        IFoodRepository repo, ICurrentUser currentUser, string name, IReadOnlyList<RecipeIngredientInput>? input,
        decimal? cookedGrams, int? servings, FoodId? recipeId, CancellationToken ct)
    {
        NutritionInput.FoodNameAndBrand(name, null);
        var list = input ?? [];
        if (list.Count == 0) throw new InvalidNutritionException("Add at least one ingredient.");
        if (list.Count > Food.MaxIngredients)
            throw new InvalidNutritionException($"A recipe has at most {Food.MaxIngredients} ingredients.");
        if (list.Any(i => i.Grams <= 0 || i.Grams > RecipeIngredient.MaxGrams))
            throw new InvalidNutritionException($"Each ingredient weighs between 0 and {RecipeIngredient.MaxGrams:0} g.");
        if (cookedGrams is { } cooked && (cooked <= 0 || cooked > RecipeIngredient.MaxGrams * 10))
            throw new InvalidNutritionException("The cooked weight must be more than 0 g.");
        if (servings is { } count && (count < 1 || count > Food.MaxRecipeServings))
            throw new InvalidNutritionException($"A recipe makes 1 to {Food.MaxRecipeServings} servings.");

        var ids = list.Select(i => new FoodId(i.FoodId)).ToList();
        var foods = (await repo.WithIds(currentUser.UserId, ids, ct)).ToDictionary(f => f.Id);
        var ingredients = new List<RecipeIngredient>(list.Count);
        foreach (var i in list)
        {
            if (!foods.TryGetValue(new FoodId(i.FoodId), out var food))
                throw new FoodNotFoundException($"Ingredient not found | User: {currentUser.UserId.Value} - Food: {i.FoodId}");
            if (food.IsRecipe || food.Id == recipeId)
                throw new InvalidNutritionException("A recipe can't be an ingredient of another recipe.");
            ingredients.Add(RecipeIngredient.Create(food, i.Grams));
        }

        if (servings is { } s && (cookedGrams ?? ingredients.Sum(i => i.Grams)) / s > ServingSize.MaxGrams)
            throw new InvalidNutritionException($"A serving weighs at most {ServingSize.MaxGrams:0} g; make it more servings.");
        if (!Food.RecipePer100G(ingredients, cookedGrams).IsPlausiblePer100G())
            throw new InvalidNutritionException(
                "With that cooked weight 100 g would hold more than 900 kcal or 100 g of macros. Check the cooked weight.");
        return ingredients;
    }
}
