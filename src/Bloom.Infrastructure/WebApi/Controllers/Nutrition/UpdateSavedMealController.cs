using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Items">The meal's foods, in order.</param>
public sealed record UpdateSavedMealBody(
    [Required, MaxLength(60)] string Name, [Required, MaxLength(30)] IReadOnlyList<SavedMealLine> Items,
    [MaxLength(16)] string? Icon = null, [MaxLength(1000)] string? Description = null);

public sealed record UpdateSavedMealRequest(
    [FromRoute] Guid SavedMealId,
    [FromBody] UpdateSavedMealBody Body,
    [FromServices] IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput> UseCase
);

public static class UpdateSavedMealController
{
    public static async Task<Ok<SavedMealData>> Invoke([AsParameters] UpdateSavedMealRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(
            new UpdateSavedMealInput(request.SavedMealId, b.Name, b.Items, b.Icon, b.Description), ct);
        return TypedResults.Ok(output.Meal);
    }
}
