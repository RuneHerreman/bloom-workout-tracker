using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetNutrientSummaryRequest(
    [FromQuery] DateOnly From,
    [FromQuery] DateOnly To,
    [FromServices] IUseCase<GetNutrientSummaryInput, NutrientSummaryData> UseCase
);

public static class GetNutrientSummaryController
{
    public static async Task<Ok<NutrientSummaryData>> Invoke([AsParameters] GetNutrientSummaryRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetNutrientSummaryInput(request.From, request.To), ct));
}
