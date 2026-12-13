using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record ImportMacroFactorRequest(
    [FromBody] ImportMacroFactorBody Body,
    [FromServices] IUseCase<ImportMacroFactorInput, ImportMacroFactorOutput> UseCase
);

/// <summary>What the browser read from a MacroFactor export; any of the three lists can be left out.</summary>
public sealed record ImportMacroFactorBody(
    [MaxLength(200)] string? FileName = null,
    [MaxLength(ImportMacroFactor.MaxDays)] List<ImportFoodDayBody>? Food = null,
    [MaxLength(ImportMacroFactor.MaxDays)] List<ImportWeightBody>? Weights = null,
    [MaxLength(ImportMacroFactor.MaxDays)] List<ImportExpenditureBody>? Expenditure = null
);

/// <summary>One day of the food log: date (yyyy-MM-dd) and what was eaten.</summary>
public sealed record ImportFoodDayBody([Required] DateOnly Date, [Required, MaxLength(FoodDay.MaxEntries)] List<ImportFoodBody> Entries);

/// <summary>
/// One food: totals for the amount eaten and when (UTC). Values are checked by the domain rather than by attributes,
/// so one bad day is reported on its own instead of rejecting the file.
/// </summary>
public sealed record ImportFoodBody(
    [Required, MaxLength(500)] string Name,
    [Required] DateTime LoggedAt,
    decimal Kcal,
    decimal ProteinG,
    decimal CarbsG,
    decimal FatG,
    decimal? FibreG = null,
    decimal? Grams = null,
    [MaxLength(500)] string? ServingName = null,
    decimal? ServingCount = null,
    Dictionary<string, decimal>? Other = null
);

public sealed record ImportWeightBody([Required] DateOnly Date, [Required] decimal WeightKg);

public sealed record ImportExpenditureBody([Required] DateOnly Date, [Required] int Kcal);

public static class ImportMacroFactorController
{
    public static async Task<Ok<ImportMacroFactorOutput>> Invoke([AsParameters] ImportMacroFactorRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var input = new ImportMacroFactorInput(
            b.FileName,
            b.Food?.Select(d => new ImportFoodDayInput(d.Date, d.Entries.Select(e => new ImportFoodInput(
                e.Name, e.LoggedAt, e.Kcal, e.ProteinG, e.CarbsG, e.FatG, e.FibreG, e.Grams, e.ServingName, e.ServingCount, e.Other)).ToList())).ToList(),
            b.Weights?.Select(w => new ImportWeightInput(w.Date, w.WeightKg)).ToList(),
            b.Expenditure?.Select(e => new ImportExpenditureInput(e.Date, e.Kcal)).ToList());
        return TypedResults.Ok(await request.UseCase.Execute(input, ct));
    }
}
