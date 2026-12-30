using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record UpdateLoggedWorkoutRequest(
    [FromRoute] Guid LoggedWorkoutId,
    [FromBody] UpdateLoggedWorkoutBody Body,
    [FromServices] IUseCase<UpdateLoggedWorkoutInput, UpdateLoggedWorkoutOutput> UseCase
);

public sealed record UpdateLoggedWorkoutBody(
    [Required, MinLength(1), MaxLength(200)] string Name,

    [Required]
    DateTime LoggedAt,

    [Required]
    List<LoggedExerciseBody> Exercises,

    [MaxLength(2000)] string? Note = null,

    [Range(0, 10, ErrorMessage = "Session RPE must be between 0 and 10")]
    int? SessionRpe = null,

    // The session's length. Left out keeps it; under 5 minutes or over 4 hours clears it.
    int? SessionMinutes = null,

    // Workout or everyday activity. Left out keeps it.
    WorkoutKind? Kind = null
);

public sealed record UpdateLoggedWorkoutResponse(Guid LoggedWorkoutId);

public static class UpdateLoggedWorkoutController
{
    public static async Task<Results<Ok<UpdateLoggedWorkoutResponse>, BadRequest>> Invoke(
        [AsParameters] UpdateLoggedWorkoutRequest request,
        CancellationToken ct
    )
    {
        var output = await request.UseCase.Execute(new UpdateLoggedWorkoutInput(
            request.LoggedWorkoutId,
            request.Body.Name,
            request.Body.LoggedAt,
            request.Body.Exercises.Select(e => e.ToInput()).ToList(),
            request.Body.Note,
            request.Body.SessionRpe,
            request.Body.SessionMinutes,
            request.Body.Kind
        ), ct);

        return TypedResults.Ok(new UpdateLoggedWorkoutResponse(output.LoggedWorkoutId));
    }
}
