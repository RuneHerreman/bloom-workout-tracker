using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Predictions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Predictions;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetLiftPredictionRequest(
    [FromRoute] Guid ExerciseId,
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetLiftPredictionInput, GetLiftPredictionOutput> UseCase
);

public static class GetLiftPredictionController
{
    public static async Task<Ok<GetLiftPredictionOutput>> Invoke([AsParameters] GetLiftPredictionRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetLiftPredictionInput(request.ExerciseId, request.Today!.Value), ct));
}
