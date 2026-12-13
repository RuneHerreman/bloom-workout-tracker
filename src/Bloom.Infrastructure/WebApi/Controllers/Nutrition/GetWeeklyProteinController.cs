using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd).</param>
public sealed record GetWeeklyProteinRequest(
    [FromServices] IUseCase<GetWeeklyProteinInput, GetWeeklyProteinOutput> UseCase,
    [FromQuery] DateOnly Today
);

public static class GetWeeklyProteinController
{
    public static async Task<Ok<GetWeeklyProteinOutput>> Invoke([AsParameters] GetWeeklyProteinRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetWeeklyProteinInput(request.Today), ct));
}
