using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Body;

/// <param name="BodyFatPct">A new body fat reading; leave out to keep the day's existing one.</param>
/// <param name="ClearBodyFat">Remove the day's body fat reading.</param>
public sealed record LogBodyMeasurementBody(decimal WeightKg, decimal? BodyFatPct = null, bool ClearBodyFat = false);

public sealed record LogBodyMeasurementRequest(
    [FromRoute] DateOnly Date,
    [FromBody] LogBodyMeasurementBody Body,
    [FromServices] IUseCase<LogBodyMeasurementInput, LogBodyMeasurementOutput> UseCase
);

public static class LogBodyMeasurementController
{
    public static async Task<Ok<BodyMeasurementData>> Invoke([AsParameters] LogBodyMeasurementRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new LogBodyMeasurementInput(
            request.Date, request.Body.WeightKg, request.Body.BodyFatPct, request.Body.ClearBodyFat), ct);
        return TypedResults.Ok(output.Entry);
    }
}
