using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

public sealed record SuggestInjuryExercisesRequest(
    [FromServices] IUseCase<SuggestInjuryExercisesInput, SuggestInjuryExercisesOutput> UseCase,
    [FromQuery] string Area
);

public static class SuggestInjuryExercisesController
{
    public static async Task<Ok<SuggestInjuryExercisesOutput>> Invoke([AsParameters] SuggestInjuryExercisesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SuggestInjuryExercisesInput(request.Area), ct));
}
