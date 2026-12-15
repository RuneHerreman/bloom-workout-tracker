using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetVo2MaxEstimateRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetVo2MaxEstimateInput, GetVo2MaxEstimateOutput> UseCase
);

public static class GetVo2MaxEstimateController
{
    public static async Task<Ok<GetVo2MaxEstimateOutput>> Invoke([AsParameters] GetVo2MaxEstimateRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetVo2MaxEstimateInput(request.Today!.Value), ct));
}
