using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Reviews;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Reviews;

/// <param name="Year">Calendar year, e.g. 2026.</param>
public sealed record GetYearInReviewRequest(
    [FromRoute][property: Range(2000, 2100)] int Year,
    [FromServices] IUseCase<GetYearInReviewInput, GetYearInReviewOutput> UseCase
);

public static class GetYearInReviewController
{
    public static async Task<Ok<GetYearInReviewOutput>> Invoke([AsParameters] GetYearInReviewRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetYearInReviewInput(request.Year), ct));
}
