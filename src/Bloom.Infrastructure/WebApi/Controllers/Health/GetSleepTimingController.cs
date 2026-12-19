using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetSleepTimingRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetSleepTimingInput, GetSleepTimingOutput> UseCase
);

public static class GetSleepTimingController
{
    public static async Task<Ok<GetSleepTimingOutput>> Invoke([AsParameters] GetSleepTimingRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSleepTimingInput(request.Today!.Value), ct));
}
