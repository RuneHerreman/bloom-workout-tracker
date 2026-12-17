using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record UpdateRecipeRequest(
    [FromRoute] Guid FoodId,
    [FromBody] RecipeBody Body,
    [FromServices] IUseCase<UpdateRecipeInput, UpdateRecipeOutput> UseCase
);

public static class UpdateRecipeController
{
    public static async Task<Ok<FoodData>> Invoke([AsParameters] UpdateRecipeRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new UpdateRecipeInput(
            request.FoodId, b.Name, b.Ingredients, b.CookedGrams, b.Servings, b.Description, b.Steps, b.Icon), ct);
        return TypedResults.Ok(output.Food);
    }
}
