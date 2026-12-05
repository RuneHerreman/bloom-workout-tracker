using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <summary>A food and an amount (foodId + grams), or a quick add (nutrients, optionally name).</summary>
/// <param name="Meal">Breakfast, Lunch, Dinner or Snacks.</param>
/// <param name="ClientId">Made up by the client; sending the same id again returns the entry already logged.</param>
public sealed record LogFoodEntryBody(
    [Required, MaxLength(16)] string Meal,
    Guid? ClientId = null,
    Guid? FoodId = null,
    decimal? Grams = null,
    [MaxLength(40)] string? ServingName = null,
    decimal? ServingCount = null,
    [MaxLength(120)] string? Name = null,
    NutrientsData? Nutrients = null);

public sealed record LogFoodEntryRequest(
    [FromRoute] DateOnly Date,
    [FromBody] LogFoodEntryBody Body,
    [FromServices] IUseCase<LogFoodEntryInput, LogFoodEntryOutput> UseCase
);

public static class LogFoodEntryController
{
    public static async Task<Ok<LogFoodEntryOutput>> Invoke([AsParameters] LogFoodEntryRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new LogFoodEntryInput(
            request.Date, b.Meal, b.ClientId, b.FoodId, b.Grams, b.ServingName, b.ServingCount, b.Name, b.Nutrients), ct);
        return TypedResults.Ok(output);
    }
}
