using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Predictions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Predictions;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetRacePredictionsRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetRacePredictionsInput, GetRacePredictionsOutput> UseCase
);

public static class GetRacePredictionsController
{
    public static async Task<Ok<GetRacePredictionsOutput>> Invoke([AsParameters] GetRacePredictionsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetRacePredictionsInput(request.Today!.Value), ct));
}
