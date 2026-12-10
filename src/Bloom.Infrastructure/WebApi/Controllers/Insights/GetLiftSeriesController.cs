using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="ExerciseId">The lift; leave out for your most-trained one.</param>
/// <param name="From">First day, yyyy-MM-dd (inclusive); leave out for everything.</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
public sealed record GetLiftSeriesRequest(
    [FromQuery] Guid? ExerciseId,
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetLiftSeriesInput, GetLiftSeriesOutput> UseCase
);

public static class GetLiftSeriesController
{
    public static async Task<Ok<GetLiftSeriesOutput>> Invoke([AsParameters] GetLiftSeriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetLiftSeriesInput(request.ExerciseId, request.From, request.To!.Value), ct));
}
