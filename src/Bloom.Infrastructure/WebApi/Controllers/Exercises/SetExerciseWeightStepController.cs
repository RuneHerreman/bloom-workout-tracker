using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Exercises;

public sealed record SetExerciseWeightStepRequest(
    [FromRoute] Guid ExerciseId,
    [FromBody] SetExerciseWeightStepBody Body,
    [FromServices] IUseCase<SetExerciseWeightStepInput, SetExerciseWeightStepOutput> UseCase
);

/// <param name="Step">1.25, 2, 2.5 or 5 kg (2.5, 5 or 10 lb); null: learn it from the logs.</param>
public sealed record SetExerciseWeightStepBody(double? Step);

public static class SetExerciseWeightStepController
{
    public static async Task<NoContent> Invoke([AsParameters] SetExerciseWeightStepRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new SetExerciseWeightStepInput(request.ExerciseId, request.Body.Step), ct);
        return TypedResults.NoContent();
    }
}
