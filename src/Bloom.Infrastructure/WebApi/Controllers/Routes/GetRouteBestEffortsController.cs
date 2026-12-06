using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

/// <param name="WorkoutId">The workout the route belongs to (a route is addressed by its workout's id).</param>
public sealed record GetRouteBestEffortsRequest(
    [FromRoute] Guid WorkoutId,
    [FromServices] IUseCase<GetRouteBestEffortsInput, GetRouteBestEffortsOutput> UseCase
);

public static class GetRouteBestEffortsController
{
    public static async Task<Ok<GetRouteBestEffortsOutput>> Invoke([AsParameters] GetRouteBestEffortsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetRouteBestEffortsInput(request.WorkoutId), ct));
}
