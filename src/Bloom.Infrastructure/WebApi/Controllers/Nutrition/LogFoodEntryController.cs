using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <summary>A food and an amount (foodId + grams), or a quick add (nutrients, optionally name).</summary>
/// <param name="LoggedAt">When it was eaten; now when left out.</param>
/// <param name="ClientId">Made up by the client; sending the same id again returns the entry already logged.</param>
public sealed record LogFoodEntryBody(
    Guid? ClientId = null,
    Guid? FoodId = null,
    decimal? Grams = null,
    [MaxLength(40)] string? ServingName = null,
    decimal? ServingCount = null,
    [MaxLength(120)] string? Name = null,
    NutrientsData? Nutrients = null,
    DateTime? LoggedAt = null);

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
            request.Date, b.ClientId, b.FoodId, b.Grams, b.ServingName, b.ServingCount, b.Name, b.Nutrients, b.LoggedAt), ct);
        return TypedResults.Ok(output);
    }
}
