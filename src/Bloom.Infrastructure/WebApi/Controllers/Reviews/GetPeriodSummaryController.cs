using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Reviews;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Reviews;

/// <param name="From">First day, yyyy-MM-dd (inclusive).</param>
/// <param name="To">Last day, yyyy-MM-dd (inclusive).</param>
public sealed record GetPeriodSummaryRequest(
    [FromQuery][property: Required] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput> UseCase
);

public static class GetPeriodSummaryController
{
    public static async Task<Ok<GetPeriodSummaryOutput>> Invoke([AsParameters] GetPeriodSummaryRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetPeriodSummaryInput(request.From!.Value, request.To!.Value), ct));
}
