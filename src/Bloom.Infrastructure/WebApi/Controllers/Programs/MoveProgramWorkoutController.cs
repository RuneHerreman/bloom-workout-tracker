using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

/// <param name="To">The day of the same week to do it on; null skips it, the planned day puts it back.</param>
public sealed record MoveProgramWorkoutBody(DateOnly? To = null);

public sealed record MoveProgramWorkoutRequest(
    [FromServices] IUseCase<MoveProgramWorkoutInput, MoveProgramWorkoutOutput> UseCase,
    [FromRoute] Guid Id,
    [FromRoute] DateOnly Date,
    [FromBody] MoveProgramWorkoutBody Body
);

public static class MoveProgramWorkoutController
{
    public static async Task<Ok<MoveProgramWorkoutOutput>> Invoke([AsParameters] MoveProgramWorkoutRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new MoveProgramWorkoutInput(request.Id, request.Date, request.Body.To), ct));
}
