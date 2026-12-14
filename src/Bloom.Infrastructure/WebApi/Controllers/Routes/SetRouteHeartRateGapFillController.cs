using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

/// <param name="Fill">Fill the gaps in this activity's heart rate from the watch (true), or show only its own (false).</param>
public sealed record SetRouteHeartRateGapFillBody(bool Fill);

/// <param name="WorkoutId">The workout the route belongs to.</param>
/// <param name="Exercise">Which exercise's route, by its order in the workout; left out: the first.</param>
public sealed record SetRouteHeartRateGapFillRequest(
    [FromRoute] Guid WorkoutId,
    [FromQuery] int? Exercise,
    [FromBody] SetRouteHeartRateGapFillBody Body,
    [FromServices] IUseCase<SetRouteHeartRateGapFillInput, SetRouteHeartRateGapFillOutput> UseCase
);

public static class SetRouteHeartRateGapFillController
{
    public static async Task<Ok<SetRouteHeartRateGapFillOutput>> Invoke([AsParameters] SetRouteHeartRateGapFillRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SetRouteHeartRateGapFillInput(request.WorkoutId, request.Body.Fill, request.Exercise), ct));
}
