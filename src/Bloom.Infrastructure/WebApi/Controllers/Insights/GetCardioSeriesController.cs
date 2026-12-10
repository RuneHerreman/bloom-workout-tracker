using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="ExerciseId">One activity; leave out for all cardio.</param>
/// <param name="From">First day, yyyy-MM-dd (inclusive); leave out for everything.</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
/// <param name="Bucket">Day, Week (default) or Month.</param>
public sealed record GetCardioSeriesRequest(
    [FromQuery] Guid? ExerciseId,
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromQuery] InsightBucket? Bucket,
    [FromServices] IUseCase<GetCardioSeriesInput, GetCardioSeriesOutput> UseCase
);

public static class GetCardioSeriesController
{
    public static async Task<Ok<GetCardioSeriesOutput>> Invoke([AsParameters] GetCardioSeriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetCardioSeriesInput(request.ExerciseId, request.From, request.To!.Value, request.Bucket ?? InsightBucket.Week), ct));
}
