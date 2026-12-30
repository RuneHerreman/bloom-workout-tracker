using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record CreateLoggedWorkoutRequest(
    [FromBody] CreateLoggedWorkoutBody Body,
    [FromServices] IUseCase<CreateLoggedWorkoutInput, CreateLoggedWorkoutOutput> UseCase
);

public sealed record CreateLoggedWorkoutBody(
    [Required, MinLength(1), MaxLength(200)] string Name,

    [Required]
    List<LoggedExerciseBody> Exercises,

    [MaxLength(2000)] string? Note = null,
    DateTime? LoggedAt = null,

    [Range(0, 10, ErrorMessage = "Session RPE must be between 0 and 10")]
    int? SessionRpe = null,

    // Made up by the client for this session; sending the same one again returns the workout it created.
    Guid? ClientId = null,

    // The template the session was started from.
    Guid? TemplateId = null,

    // When a session logged live started and was saved; a length under 5 minutes or over 4 hours is ignored.
    DateTime? StartedAt = null,
    DateTime? EndedAt = null,

    // Everyday: a ride to school, a walk; never counted as a workout.
    WorkoutKind Kind = WorkoutKind.Workout
);

public sealed record CreateLoggedWorkoutResponse(Guid LoggedWorkoutId);

public static class CreateLoggedWorkoutController
{
    public static async Task<Results<Ok<CreateLoggedWorkoutResponse>, BadRequest>> Invoke(
        [AsParameters] CreateLoggedWorkoutRequest request,
        CancellationToken ct
    )
    {
        var output = await request.UseCase.Execute(new CreateLoggedWorkoutInput(
            request.Body.Name,
            request.Body.Exercises.Select(e => e.ToInput()).ToList(),
            request.Body.Note,
            request.Body.LoggedAt,
            SessionRpe: request.Body.SessionRpe,
            ClientId: request.Body.ClientId,
            TemplateId: request.Body.TemplateId,
            StartedAt: request.Body.StartedAt,
            EndedAt: request.Body.EndedAt,
            Kind: request.Body.Kind
        ), ct);

        return TypedResults.Ok(new CreateLoggedWorkoutResponse(output.LoggedWorkoutId));
    }
}
