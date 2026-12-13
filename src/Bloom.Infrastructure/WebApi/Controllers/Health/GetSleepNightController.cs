using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Date">yyyy-MM-dd, the local date of waking up.</param>
public sealed record GetSleepNightRequest(
    [FromRoute] DateOnly Date,
    [FromServices] IUseCase<GetSleepNightInput, GetSleepNightOutput> UseCase
);

public static class GetSleepNightController
{
    public static async Task<Ok<GetSleepNightOutput>> Invoke([AsParameters] GetSleepNightRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSleepNightInput(request.Date), ct));
}
