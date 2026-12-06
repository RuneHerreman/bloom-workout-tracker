using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">A day (yyyy-MM-dd) to get the targets that applied then; leave out for the latest.</param>
public sealed record GetNutritionTargetsRequest(
    [FromServices] IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> UseCase,
    [FromQuery] DateOnly? Date = null
);

public static class GetNutritionTargetsController
{
    public static async Task<Ok<GetNutritionTargetsOutput>> Invoke([AsParameters] GetNutritionTargetsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetNutritionTargetsInput(request.Date), ct));
}
