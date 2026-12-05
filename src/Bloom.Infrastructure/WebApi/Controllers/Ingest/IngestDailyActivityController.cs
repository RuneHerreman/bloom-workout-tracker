using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

public sealed record DailyActivityRecordBody(
    DateOnly Date,
    string? Source = null,
    string? ExternalId = null,
    int? Steps = null,
    decimal? ActiveKcal = null,
    decimal? DistanceM = null,
    int? Floors = null,
    int? ActiveMinutes = null
);

/// <summary>
/// The batch is a bare JSON array. Each record is validated by the domain, not here, so one bad record is reported
/// by index instead of rejecting the whole batch.
/// </summary>
public sealed record IngestDailyActivityRequest(
    [FromBody][property: Required, MaxLength(HealthIngestLimits.MaxRecords)] List<DailyActivityRecordBody> Records,
    [FromServices] IUseCase<IngestDailyActivityInput, IngestDailyActivityOutput> UseCase
);

public static class IngestDailyActivityController
{
    public static async Task<Ok<HealthIngestOutput>> Invoke([AsParameters] IngestDailyActivityRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new IngestDailyActivityInput([.. request.Records.Select(r => new DailyActivityRecordInput(r.Source, r.ExternalId, r.Date, r.Steps, r.ActiveKcal, r.DistanceM, r.Floors, r.ActiveMinutes))]), ct);
        return TypedResults.Ok(output.Result);
    }
}
