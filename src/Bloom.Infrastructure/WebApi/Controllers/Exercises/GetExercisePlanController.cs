using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.SessionPlans;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Exercises;

/// <param name="Date">The client's day, yyyy-MM-dd.</param>
/// <param name="Reps">The working sets' reps, one value per set; left out: last session's.</param>
/// <param name="Rir">The RIR to aim for on every working set; left out: last session's.</param>
public sealed record GetExercisePlanRequest(
    [FromRoute] Guid ExerciseId,
    [FromQuery][property: Required] DateOnly? Date,
    [FromQuery] int[]? Reps,
    [FromQuery][property: Range(0, 10)] int? Rir,
    [FromServices] IUseCase<GetExercisePlanInput, GetExercisePlanOutput> UseCase
);

public static class GetExercisePlanController
{
    public static async Task<Ok<GetExercisePlanOutput>> Invoke([AsParameters] GetExercisePlanRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new GetExercisePlanInput(request.ExerciseId, request.Date!.Value, request.Reps?.Where(r => r is > 0 and <= 100).Take(20).ToList(), request.Rir), ct));
}
