using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetInsightsOverviewRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetInsightsOverviewInput, GetInsightsOverviewOutput> UseCase
);

public static class GetInsightsOverviewController
{
    public static async Task<Ok<GetInsightsOverviewOutput>> Invoke([AsParameters] GetInsightsOverviewRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetInsightsOverviewInput(request.Today!.Value), ct));
}
