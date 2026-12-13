using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

/// <summary>One thing eaten. Totals as eaten, not per 100 g.</summary>
public sealed record FoodEntryRecordBody(
    DateTimeOffset LoggedAt, string? Name, decimal Kcal, decimal ProteinG, decimal CarbsG, decimal FatG,
    decimal? FibreG = null, string? Amount = null, string? Source = null, string? ExternalId = null);

/// <summary>The batch is a bare JSON array; each record is checked on its own so one bad record doesn't reject the rest.</summary>
public sealed record IngestFoodEntriesRequest(
    [FromBody][property: Required, MaxLength(HealthIngestLimits.MaxRecords)] List<FoodEntryRecordBody> Records,
    [FromServices] IUseCase<IngestFoodEntriesInput, IngestFoodEntriesOutput> UseCase
);

public static class IngestFoodEntriesController
{
    public static async Task<Ok<HealthIngestOutput>> Invoke([AsParameters] IngestFoodEntriesRequest request, CancellationToken ct)
    {
        var records = request.Records.Select(r => new FoodEntryRecordInput(
            r.Source, r.ExternalId, r.LoggedAt, r.Name, r.Kcal, r.ProteinG, r.CarbsG, r.FatG, r.FibreG, r.Amount));
        var output = await request.UseCase.Execute(new IngestFoodEntriesInput([.. records]), ct);
        return TypedResults.Ok(output.Result);
    }
}
