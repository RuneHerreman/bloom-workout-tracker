using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record SetNutritionTargetsBody(
    [Range(500, 10000)] int Kcal,
    [Range(0, 1500)] int ProteinG,
    [Range(0, 1500)] int CarbsG,
    [Range(0, 1500)] int FatG);

public sealed record SetNutritionTargetsRequest(
    [FromBody] SetNutritionTargetsBody Body,
    [FromServices] IUseCase<SetNutritionTargetsInput, SetNutritionTargetsOutput> UseCase
);

public static class SetNutritionTargetsController
{
    public static async Task<Ok<NutritionTargetsData>> Invoke([AsParameters] SetNutritionTargetsRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new SetNutritionTargetsInput(b.Kcal, b.ProteinG, b.CarbsG, b.FatG), ct);
        return TypedResults.Ok(output.Targets);
    }
}
