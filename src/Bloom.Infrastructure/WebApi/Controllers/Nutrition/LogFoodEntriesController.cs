using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="ClientId">Made up by the client; the items get ids derived from it, so sending it again logs nothing twice.</param>
/// <param name="LoggedAt">When it was eaten; now when left out.</param>
public sealed record LogFoodEntriesBody(
    [Required, MinLength(1), MaxLength(30)] IReadOnlyList<FoodEntryItem> Items,
    Guid? ClientId = null,
    DateTime? LoggedAt = null);

public sealed record LogFoodEntriesRequest(
    [FromRoute] DateOnly Date,
    [FromBody] LogFoodEntriesBody Body,
    [FromServices] IUseCase<LogFoodEntriesInput, LogFoodEntriesOutput> UseCase
);

public static class LogFoodEntriesController
{
    public static async Task<Ok<LogFoodEntriesOutput>> Invoke([AsParameters] LogFoodEntriesRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new LogFoodEntriesInput(request.Date, b.Items, b.ClientId, b.LoggedAt), ct);
        return TypedResults.Ok(output);
    }
}
