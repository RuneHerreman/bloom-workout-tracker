using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Key">A nutrient key from GET /api/food/nutrients (not energy or a macro).</param>
/// <param name="Min">Your goal, in the nutrient's unit.</param>
/// <param name="Max">Your limit, in the nutrient's unit.</param>
/// <param name="Off">No target for this nutrient.</param>
public sealed record NutrientTargetBody([Required, MaxLength(40)] string Key, decimal? Min = null, decimal? Max = null, bool? Off = null);

/// <param name="Nutrients">Every nutrient you set yourself; the rest follow the reference values. Empty resets all.</param>
/// <param name="From">The client's date (yyyy-MM-dd): applies from this day on; earlier days keep theirs. Defaults to today.</param>
public sealed record SetNutrientTargetsBody([Required, MaxLength(100)] IReadOnlyList<NutrientTargetBody> Nutrients, DateOnly? From = null);

public sealed record SetNutrientTargetsRequest(
    [FromBody] SetNutrientTargetsBody Body,
    [FromServices] IUseCase<SetNutrientTargetsInput, SetNutrientTargetsOutput> UseCase
);

public static class SetNutrientTargetsController
{
    public static async Task<Ok<NutrientTargetsData>> Invoke([AsParameters] SetNutrientTargetsRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var changes = b.Nutrients.Select(n => new NutrientTargetChange(n.Key, n.Min, n.Max, n.Off ?? false)).ToList();
        return TypedResults.Ok((await request.UseCase.Execute(new SetNutrientTargetsInput(changes, b.From), ct)).Targets);
    }
}
