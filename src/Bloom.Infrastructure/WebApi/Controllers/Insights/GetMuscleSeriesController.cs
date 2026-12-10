using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="Muscle">A body area (Chest, Back, Legs, ...); leave out for the most trained.</param>
/// <param name="From">First day, yyyy-MM-dd (inclusive); leave out for everything.</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
/// <param name="Bucket">Day, Week (default) or Month.</param>
public sealed record GetMuscleSeriesRequest(
    [FromQuery][property: MaxLength(64)] string? Muscle,
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromQuery] InsightBucket? Bucket,
    [FromServices] IUseCase<GetMuscleSeriesInput, GetMuscleSeriesOutput> UseCase
);

public static class GetMuscleSeriesController
{
    public static async Task<Ok<GetMuscleSeriesOutput>> Invoke([AsParameters] GetMuscleSeriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetMuscleSeriesInput(request.Muscle, request.From, request.To!.Value, request.Bucket ?? InsightBucket.Week), ct));
}
