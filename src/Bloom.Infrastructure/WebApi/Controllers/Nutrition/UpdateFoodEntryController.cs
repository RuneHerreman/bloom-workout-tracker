using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <summary>For an entry from a food: grams (and the portion). For a quick add: nutrients and name. LoggedAt moves it (alone: only that).</summary>
public sealed record UpdateFoodEntryBody(
    decimal? Grams = null,
    [MaxLength(40)] string? ServingName = null,
    decimal? ServingCount = null,
    [MaxLength(120)] string? Name = null,
    NutrientsData? Nutrients = null,
    DateTime? LoggedAt = null);

public sealed record UpdateFoodEntryRequest(
    [FromRoute] DateOnly Date,
    [FromRoute] Guid EntryId,
    [FromBody] UpdateFoodEntryBody Body,
    [FromServices] IUseCase<UpdateFoodEntryInput, UpdateFoodEntryOutput> UseCase
);

public static class UpdateFoodEntryController
{
    public static async Task<Ok<UpdateFoodEntryOutput>> Invoke([AsParameters] UpdateFoodEntryRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new UpdateFoodEntryInput(
            request.Date, request.EntryId, b.Grams, b.ServingName, b.ServingCount, b.Name, b.Nutrients, b.LoggedAt), ct);
        return TypedResults.Ok(output);
    }
}
