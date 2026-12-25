using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Date">yyyy-MM-dd, a local calendar day.</param>
/// <param name="Tz">IANA time zone whose midnight starts the day ("Europe/Brussels"); UTC when left out or unknown.</param>
public sealed record GetHeartRateDayRequest(
    [FromRoute] DateOnly Date,
    [FromQuery][property: MaxLength(64)] string? Tz,
    [FromServices] IUseCase<GetHeartRateDayInput, GetHeartRateDayOutput> UseCase
);

public static class GetHeartRateDayController
{
    public static async Task<Ok<GetHeartRateDayOutput>> Invoke([AsParameters] GetHeartRateDayRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetHeartRateDayInput(request.Date, request.Tz, Detail: true), ct));
}
