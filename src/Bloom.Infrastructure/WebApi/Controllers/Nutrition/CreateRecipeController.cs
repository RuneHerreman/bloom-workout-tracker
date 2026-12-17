using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="CookedGrams">The weight once made; leave it out to use the ingredients' weight together.</param>
/// <param name="Servings">How many servings it makes, to log it by the serving.</param>
public sealed record RecipeBody(
    [Required, MaxLength(120)] string Name,
    [Required, MaxLength(50)] IReadOnlyList<RecipeIngredientInput> Ingredients,
    decimal? CookedGrams = null,
    [Range(1, 100)] int? Servings = null,
    [MaxLength(1000)] string? Description = null,
    [MaxLength(30)] IReadOnlyList<string>? Steps = null,
    [MaxLength(16)] string? Icon = null);

public sealed record CreateRecipeRequest(
    [FromBody] RecipeBody Body,
    [FromServices] IUseCase<CreateRecipeInput, CreateRecipeOutput> UseCase
);

public static class CreateRecipeController
{
    public static async Task<Created<FoodData>> Invoke([AsParameters] CreateRecipeRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new CreateRecipeInput(b.Name, b.Ingredients, b.CookedGrams, b.Servings, b.Description, b.Steps, b.Icon), ct);
        return TypedResults.Created($"/api/food/foods/{output.Food.Id}", output.Food);
    }
}
