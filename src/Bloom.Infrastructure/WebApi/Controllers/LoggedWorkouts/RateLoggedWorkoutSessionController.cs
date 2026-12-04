using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record RateLoggedWorkoutSessionRequest(
    [FromRoute] Guid LoggedWorkoutId,
    [FromBody] RateLoggedWorkoutSessionBody Body,
    [FromServices] IUseCase<RateLoggedWorkoutSessionInput> UseCase
);

public sealed record RateLoggedWorkoutSessionBody(
    [Range(0, 10, ErrorMessage = "Session RPE must be between 0 and 10")]
    int? SessionRpe
);

public static class RateLoggedWorkoutSessionController
{
    public static async Task<Results<NoContent, BadRequest>> Invoke(
        [AsParameters] RateLoggedWorkoutSessionRequest request,
        CancellationToken ct
    )
    {
        await request.UseCase.Execute(new RateLoggedWorkoutSessionInput(
            request.LoggedWorkoutId,
            request.Body.SessionRpe
        ), ct);

        return TypedResults.NoContent();
    }
}
