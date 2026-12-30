using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="ExerciseId">One exercise; leave out for the one done most in the period, or for a total.</param>
/// <param name="Total">Strength or Cardio: everything of that kind together, instead of one exercise.</param>
/// <param name="From">First day, yyyy-MM-dd (inclusive); leave out for everything.</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
/// <param name="Bucket">Day, Week (default) or Month.</param>
public sealed record GetExerciseSeriesRequest(
    [FromQuery] Guid? ExerciseId,
    [FromQuery] ExerciseMeasure? Total,
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromQuery] InsightBucket? Bucket,
    [FromServices] IUseCase<GetExerciseSeriesInput, GetExerciseSeriesOutput> UseCase
);

public static class GetExerciseSeriesController
{
    public static async Task<Ok<GetExerciseSeriesOutput>> Invoke([AsParameters] GetExerciseSeriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new GetExerciseSeriesInput(request.ExerciseId, request.Total, request.From, request.To!.Value, request.Bucket ?? InsightBucket.Week), ct));
}
