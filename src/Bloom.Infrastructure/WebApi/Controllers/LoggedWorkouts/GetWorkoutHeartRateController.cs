using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record GetWorkoutHeartRateRequest(
    [FromRoute] Guid LoggedWorkoutId,
    [FromServices] IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput> UseCase
);

public static class GetWorkoutHeartRateController
{
    public static async Task<Ok<GetWorkoutHeartRateOutput>> Invoke([AsParameters] GetWorkoutHeartRateRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetWorkoutHeartRateInput(request.LoggedWorkoutId), ct));
}
