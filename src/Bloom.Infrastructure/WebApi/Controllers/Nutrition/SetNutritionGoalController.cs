using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Goal">Lose, Maintain or Gain.</param>
/// <param name="RatePct">% of body weight per week (ignored when maintaining).</param>
/// <param name="ProteinPerKg">Protein in g per kg of body weight.</param>
/// <param name="Split">Balanced, LowFat or LowCarb.</param>
/// <param name="CheckInDay">Monday … Sunday.</param>
public sealed record SetNutritionGoalBody(
    [Required] string Goal,
    [Range(0, 1.5)] decimal RatePct,
    [Range(1.2, 3.2)] decimal ProteinPerKg,
    [Required] string Split,
    [Required] string CheckInDay);

public sealed record SetNutritionGoalRequest(
    [FromBody] SetNutritionGoalBody Body,
    [FromServices] IUseCase<SetNutritionGoalInput, SetNutritionGoalOutput> UseCase
);

public static class SetNutritionGoalController
{
    public static async Task<Ok<NutritionGoalData>> Invoke([AsParameters] SetNutritionGoalRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new SetNutritionGoalInput(b.Goal, b.RatePct, b.ProteinPerKg, b.Split, b.CheckInDay), ct);
        return TypedResults.Ok(output.Goal);
    }
}
