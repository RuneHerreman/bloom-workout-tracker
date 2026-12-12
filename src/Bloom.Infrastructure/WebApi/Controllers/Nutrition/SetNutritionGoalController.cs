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
/// <param name="TrainingShiftPct">% more calories on training days, less on rest days; 0 = the same every day, left out = unchanged.</param>
/// <param name="From">The client's date: a changed shift applies from this day on. Defaults to today.</param>
/// <param name="TargetWeightKg">The weight to reach in kg; left out = none. Ignored when maintaining.</param>
public sealed record SetNutritionGoalBody(
    [Required] string Goal,
    [Range(0, 1.5)] decimal RatePct,
    [Range(1.2, 3.2)] decimal ProteinPerKg,
    [Required] string Split,
    [Required] string CheckInDay,
    [Range(0, 20)] int? TrainingShiftPct = null,
    DateOnly? From = null,
    [Range(30, 300)] decimal? TargetWeightKg = null);

public sealed record SetNutritionGoalRequest(
    [FromBody] SetNutritionGoalBody Body,
    [FromServices] IUseCase<SetNutritionGoalInput, SetNutritionGoalOutput> UseCase
);

public static class SetNutritionGoalController
{
    public static async Task<Ok<NutritionGoalData>> Invoke([AsParameters] SetNutritionGoalRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new SetNutritionGoalInput(b.Goal, b.RatePct, b.ProteinPerKg, b.Split, b.CheckInDay, b.TrainingShiftPct, b.From, b.TargetWeightKg), ct);
        return TypedResults.Ok(output.Goal);
    }
}
