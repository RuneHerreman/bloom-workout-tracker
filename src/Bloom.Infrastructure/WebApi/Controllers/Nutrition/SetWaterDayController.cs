using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Ml">The day's total in millilitres.</param>
public sealed record SetWaterDayBody([Range(0, WaterDay.MaxMl)] int Ml);

public sealed record SetWaterDayRequest(
    [FromRoute] DateOnly Date,
    [FromBody] SetWaterDayBody Body,
    [FromServices] IUseCase<SetWaterDayInput, SetWaterDayOutput> UseCase
);

public static class SetWaterDayController
{
    public static async Task<Ok<SetWaterDayOutput>> Invoke([AsParameters] SetWaterDayRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new SetWaterDayInput(request.Date, request.Body.Ml), ct));
    }
}
