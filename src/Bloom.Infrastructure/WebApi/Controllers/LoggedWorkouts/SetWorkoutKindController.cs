using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

/// <param name="Kind">Workout, or Everyday for activity that doesn't count as one.</param>
public sealed record SetWorkoutKindBody([property: Required] WorkoutKind? Kind);

public sealed record SetWorkoutKindRequest(
    [FromRoute] Guid LoggedWorkoutId,
    [FromBody] SetWorkoutKindBody Body,
    [FromServices] IUseCase<SetWorkoutKindInput> UseCase
);

public static class SetWorkoutKindController
{
    public static async Task<NoContent> Invoke([AsParameters] SetWorkoutKindRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new SetWorkoutKindInput(request.LoggedWorkoutId, request.Body.Kind!.Value), ct);
        return TypedResults.NoContent();
    }
}
