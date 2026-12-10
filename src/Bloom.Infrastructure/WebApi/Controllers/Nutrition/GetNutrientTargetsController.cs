using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">The client's date (yyyy-MM-dd).</param>
public sealed record GetNutrientTargetsRequest(
    [FromQuery] DateOnly Date,
    [FromServices] IUseCase<GetNutrientTargetsInput, GetNutrientTargetsOutput> UseCase
);

public static class GetNutrientTargetsController
{
    public static async Task<Ok<GetNutrientTargetsOutput>> Invoke([AsParameters] GetNutrientTargetsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetNutrientTargetsInput(request.Date), ct));
}
