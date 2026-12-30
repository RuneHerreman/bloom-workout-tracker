using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

/// <param name="Dates">The days the workouts were planned on.</param>
public sealed record SkipProgramWorkoutsBody([property: MinLength(1), MaxLength(SkipProgramWorkouts.MaxDates)] IReadOnlyList<DateOnly> Dates);

public sealed record SkipProgramWorkoutsRequest(
    [FromServices] IUseCase<SkipProgramWorkoutsInput, SkipProgramWorkoutsOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] SkipProgramWorkoutsBody Body
);

public static class SkipProgramWorkoutsController
{
    public static async Task<Ok<SkipProgramWorkoutsOutput>> Invoke([AsParameters] SkipProgramWorkoutsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SkipProgramWorkoutsInput(request.Id, request.Body.Dates), ct));
}
