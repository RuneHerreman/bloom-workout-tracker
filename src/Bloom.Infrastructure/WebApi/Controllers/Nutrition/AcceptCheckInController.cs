using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <summary>Your own values instead of the suggestion.</summary>
public sealed record EditedTargetsBody(
    [Range(500, 10000)] int Kcal,
    [Range(0, 1500)] int ProteinG,
    [Range(0, 1500)] int CarbsG,
    [Range(0, 1500)] int FatG);

/// <param name="From">The client's date (yyyy-MM-dd): the targets apply from this day on.</param>
/// <param name="Edited">Leave out to accept the suggestion as it is.</param>
public sealed record AcceptCheckInBody(DateOnly From, EditedTargetsBody? Edited = null);

public sealed record AcceptCheckInRequest(
    [FromRoute] Guid CheckInId,
    [FromBody] AcceptCheckInBody Body,
    [FromServices] IUseCase<AcceptCheckInInput, AcceptCheckInOutput> UseCase
);

public static class AcceptCheckInController
{
    public static async Task<Ok<NutritionTargetsData>> Invoke([AsParameters] AcceptCheckInRequest request, CancellationToken ct)
    {
        var e = request.Body.Edited;
        var edited = e is null ? null : new NutritionTargetsInput(e.Kcal, e.ProteinG, e.CarbsG, e.FatG);
        var output = await request.UseCase.Execute(new AcceptCheckInInput(request.CheckInId, request.Body.From, edited), ct);
        return TypedResults.Ok(output.Targets);
    }
}
