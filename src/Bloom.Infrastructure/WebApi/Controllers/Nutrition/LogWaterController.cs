using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Ml">Millilitres drunk, added to the day.</param>
/// <param name="ClientId">Made up by the client; sending the same id again logs it once.</param>
public sealed record LogWaterBody([Range(1, WaterDay.MaxMl)] int Ml, Guid? ClientId = null);

public sealed record LogWaterRequest(
    [FromRoute] DateOnly Date,
    [FromBody] LogWaterBody Body,
    [FromServices] IUseCase<LogWaterInput, LogWaterOutput> UseCase
);

public static class LogWaterController
{
    public static async Task<Ok<LogWaterOutput>> Invoke([AsParameters] LogWaterRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new LogWaterInput(request.Date, request.Body.Ml, request.Body.ClientId), ct));
    }
}
