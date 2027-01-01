using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

/// <param name="WorkoutId">The logged workout that did it; null = none of them did.</param>
public sealed record LinkProgramWorkoutBody(Guid? WorkoutId = null);

public sealed record LinkProgramWorkoutRequest(
    [FromServices] IUseCase<LinkProgramWorkoutInput, LinkProgramWorkoutOutput> UseCase,
    [FromRoute] Guid Id,
    [FromRoute] DateOnly Date,
    [FromBody] LinkProgramWorkoutBody Body
);

public static class LinkProgramWorkoutController
{
    public static async Task<Ok<LinkProgramWorkoutOutput>> Invoke([AsParameters] LinkProgramWorkoutRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new LinkProgramWorkoutInput(request.Id, request.Date, request.Body.WorkoutId), ct));
}
