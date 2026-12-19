using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Predictions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Predictions;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetCriticalSpeedRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetCriticalSpeedInput, GetCriticalSpeedOutput> UseCase
);

public static class GetCriticalSpeedController
{
    public static async Task<Ok<GetCriticalSpeedOutput>> Invoke([AsParameters] GetCriticalSpeedRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetCriticalSpeedInput(request.Today!.Value), ct));
}
