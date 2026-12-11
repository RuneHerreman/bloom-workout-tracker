using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

public sealed record GetWorkoutInsightRequest(
    [FromRoute] Guid WorkoutId,
    [FromServices] IUseCase<GetWorkoutInsightInput, GetWorkoutInsightOutput> UseCase
);

public static class GetWorkoutInsightController
{
    public static async Task<Ok<GetWorkoutInsightOutput>> Invoke([AsParameters] GetWorkoutInsightRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetWorkoutInsightInput(request.WorkoutId), ct));
}
