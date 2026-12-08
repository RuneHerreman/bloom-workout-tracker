using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="ExternalId">The id the search gave: a barcode for Open Food Facts, "usda:173944" for a generic food.</param>
/// <param name="Source">The search's source: "OpenFoodFacts" (the default) or "Generic".</param>
public sealed record DatabaseFoodBody(
    [Required, RegularExpression(@"^(\d{6,14}|[a-z]{2,8}:\d{1,20})$")] string ExternalId,
    [Required, MaxLength(120)] string Name,
    [MaxLength(80)] string? Brand,
    [Required] NutrientsData Per100G,
    [MaxLength(10)] IReadOnlyList<ServingSizeData>? Servings = null,
    [RegularExpression("^(OpenFoodFacts|Generic)$")] string? Source = null);

public sealed record SaveDatabaseFoodRequest(
    [FromBody] DatabaseFoodBody Body,
    [FromServices] IUseCase<SaveDatabaseFoodInput, SaveDatabaseFoodOutput> UseCase
);

public static class SaveDatabaseFoodController
{
    public static async Task<Ok<SaveDatabaseFoodOutput>> Invoke([AsParameters] SaveDatabaseFoodRequest request, CancellationToken ct)
    {
        var b = request.Body;
        return TypedResults.Ok(await request.UseCase.Execute(new SaveDatabaseFoodInput(b.ExternalId, b.Name, b.Brand, b.Per100G, b.Servings, b.Source), ct));
    }
}
