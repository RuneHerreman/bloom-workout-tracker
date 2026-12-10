using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="From">First day, yyyy-MM-dd (inclusive); leave out for everything.</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
/// <param name="Bucket">Day, Week (default) or Month.</param>
public sealed record GetTrainingSeriesRequest(
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromQuery] InsightBucket? Bucket,
    [FromServices] IUseCase<GetTrainingSeriesInput, GetTrainingSeriesOutput> UseCase
);

public static class GetTrainingSeriesController
{
    public static async Task<Ok<GetTrainingSeriesOutput>> Invoke([AsParameters] GetTrainingSeriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetTrainingSeriesInput(request.From, request.To!.Value, request.Bucket ?? InsightBucket.Week), ct));
}
