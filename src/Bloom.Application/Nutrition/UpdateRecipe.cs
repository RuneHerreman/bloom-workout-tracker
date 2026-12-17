using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record UpdateRecipeInput(
    Guid FoodId, string Name, IReadOnlyList<RecipeIngredientInput> Ingredients, decimal? CookedGrams = null, int? Servings = null,
    string? Description = null, IReadOnlyList<string>? Steps = null, string? Icon = null);

public sealed record UpdateRecipeOutput(FoodData Food);

/// <summary>Changes a recipe. Entries already logged keep the values they were logged with.</summary>
public class UpdateRecipe(IUnitOfWork uow, ICurrentUser currentUser, ILogger<UpdateRecipe> logger)
    : IUseCase<UpdateRecipeInput, UpdateRecipeOutput>
{
    public async Task<UpdateRecipeOutput> Execute(UpdateRecipeInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IFoodRepository>();
        var recipe = await OwnFood.Load(repo, currentUser, input.FoodId);
        if (!recipe.IsRecipe) throw new InvalidNutritionException("This food isn't a recipe.");
        var ingredients = await RecipeInput.Ingredients(
            repo, currentUser, input.Name, input.Ingredients, input.CookedGrams, input.Servings, recipe.Id, ct, recipe.Ingredients);
        RecipeInput.Texts(input.Description, input.Steps, input.Icon);

        recipe.UpdateRecipe(input.Name, ingredients, input.CookedGrams, input.Servings);
        recipe.SetInstructions(input.Description, input.Steps);
        recipe.SetIcon(input.Icon);
        await repo.Save(recipe);
        await uow.Do(ct);

        logger.LogInformation("Recipe updated | User: {UserId} - Food: {FoodId}", currentUser.UserId, recipe.Id);
        return new UpdateRecipeOutput(recipe.ToData());
    }
}
