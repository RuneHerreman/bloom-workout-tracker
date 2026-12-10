using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.TrainingLoad;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.TrainingLoad;

/// <param name="From">First date, yyyy-MM-dd (inclusive).</param>
/// <param name="To">Last date, yyyy-MM-dd (inclusive).</param>
public sealed record GetTrainingLoadRequest(
    [FromQuery][property: Required] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput> UseCase
);

public static class GetTrainingLoadController
{
    public static async Task<Ok<GetTrainingLoadOutput>> Invoke([AsParameters] GetTrainingLoadRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetTrainingLoadInput(request.From!.Value, request.To!.Value), ct));
}
