using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetNutritionTargetsRequest(
    [FromServices] IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> UseCase
);

public static class GetNutritionTargetsController
{
    public static async Task<Ok<GetNutritionTargetsOutput>> Invoke([AsParameters] GetNutritionTargetsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetNutritionTargetsInput(), ct));
}
