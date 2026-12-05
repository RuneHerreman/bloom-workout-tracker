using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Status">Complete, or Incomplete when not everything eaten was logged.</param>
public sealed record SetFoodDayStatusBody([Required, MaxLength(16)] string Status);

public sealed record SetFoodDayStatusRequest(
    [FromRoute] DateOnly Date,
    [FromBody] SetFoodDayStatusBody Body,
    [FromServices] IUseCase<SetFoodDayStatusInput, SetFoodDayStatusOutput> UseCase
);

public static class SetFoodDayStatusController
{
    public static async Task<Ok<FoodDayData>> Invoke([AsParameters] SetFoodDayStatusRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new SetFoodDayStatusInput(request.Date, request.Body.Status), ct);
        return TypedResults.Ok(output.Day);
    }
}
