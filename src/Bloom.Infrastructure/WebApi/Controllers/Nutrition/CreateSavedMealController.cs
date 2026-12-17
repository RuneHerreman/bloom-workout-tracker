using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">The day the meal was logged on.</param>
/// <param name="EntryIds">The entries to save; leave it out to save everything logged that day.</param>
/// <param name="Foods">Save these amounts of your foods instead of logged entries.</param>
/// <param name="Icon">The meal's picture (an icon name, like a food's); leave it out to show its first food's.</param>
public sealed record CreateSavedMealBody(
    [Required, MaxLength(60)] string Name, DateOnly Date, [MaxLength(30)] IReadOnlyList<Guid>? EntryIds = null,
    [MaxLength(30)] IReadOnlyList<SavedMealFood>? Foods = null, [MaxLength(16)] string? Icon = null,
    [MaxLength(1000)] string? Description = null);

public sealed record CreateSavedMealRequest(
    [FromBody] CreateSavedMealBody Body,
    [FromServices] IUseCase<CreateSavedMealInput, CreateSavedMealOutput> UseCase
);

public static class CreateSavedMealController
{
    public static async Task<Created<SavedMealData>> Invoke([AsParameters] CreateSavedMealRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new CreateSavedMealInput(b.Name, b.Date, b.EntryIds, b.Foods, b.Icon, b.Description), ct);
        return TypedResults.Created($"/api/food/saved-meals/{output.Meal.Id}", output.Meal);
    }
}
