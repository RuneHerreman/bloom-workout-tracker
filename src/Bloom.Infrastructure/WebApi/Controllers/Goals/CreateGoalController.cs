using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

/// <param name="Kind">BodyWeight, BodyFat, Lift, CardioTime, Frequency or Distance.</param>
/// <param name="Target">In kg, %, seconds, sessions a week or km a month, by kind.</param>
/// <param name="Today">The client's date, yyyy-MM-dd: the goal starts on it.</param>
/// <param name="ExerciseId">Needed for Lift and CardioTime; Distance counts all cardio without one.</param>
/// <param name="Reps">Lift: for how many reps; left out = the estimated one rep max.</param>
/// <param name="DistanceKm">CardioTime: over how far.</param>
/// <param name="Periods">Frequency and Distance: how many weeks or months in a row (1 when left out).</param>
public sealed record CreateGoalBody(
    [Required] string Kind,
    decimal Target,
    [Required] DateOnly? Today,
    DateOnly? Deadline = null,
    Guid? ExerciseId = null,
    int? Reps = null,
    decimal? DistanceKm = null,
    int? Periods = null);

public sealed record CreateGoalRequest(
    [FromBody] CreateGoalBody Body,
    [FromServices] IUseCase<CreateGoalInput, CreateGoalOutput> UseCase
);

public static class CreateGoalController
{
    public static async Task<Ok<CreateGoalOutput>> Invoke([AsParameters] CreateGoalRequest request, CancellationToken ct)
    {
        var b = request.Body;
        return TypedResults.Ok(await request.UseCase.Execute(
            new CreateGoalInput(b.Kind, b.Target, b.Today!.Value, b.Deadline, b.ExerciseId, b.Reps, b.DistanceKm, b.Periods), ct));
    }
}
