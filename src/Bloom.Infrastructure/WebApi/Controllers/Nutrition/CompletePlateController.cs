using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">The client's date (yyyy-MM-dd).</param>
/// <param name="At">The client's time with its offset (ISO 8601).</param>
/// <param name="Plate">What's on the plate, each as "foodId:grams" (repeat the parameter).</param>
public sealed record CompletePlateRequest(
    [FromQuery] DateOnly Date,
    [FromQuery] DateTimeOffset At,
    [FromQuery] string[] Plate,
    [FromServices] IUseCase<CompletePlateInput, CompletePlateOutput> UseCase
);

public static class CompletePlateController
{
    public static async Task<Ok<CompletePlateOutput>> Invoke([AsParameters] CompletePlateRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new CompletePlateInput(request.Date, request.At, request.Plate.Select(Parse).ToList()), ct));

    private static PlateFood Parse(string item) =>
        item.Split(':') is [var id, var grams] && Guid.TryParse(id, out var food)
        && decimal.TryParse(grams, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var amount)
            ? new PlateFood(food, amount)
            : throw new InvalidNutritionException("A plate item is \"foodId:grams\".");
}
