using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

public sealed record HeartMetricsRecordBody(
    DateOnly Date,
    string? Source = null,
    string? ExternalId = null,
    int? RestingHr = null,
    decimal? HrvRmssdMs = null,
    decimal? SpO2Pct = null,
    decimal? RespiratoryRate = null,
    decimal? SkinTempDeltaC = null
);

/// <summary>
/// The batch is a bare JSON array. Each record is validated by the domain, not here, so one bad record is reported
/// by index instead of rejecting the whole batch.
/// </summary>
public sealed record IngestHeartMetricsRequest(
    [FromBody][property: Required, MaxLength(HealthIngestLimits.MaxRecords)] List<HeartMetricsRecordBody> Records,
    [FromServices] IUseCase<IngestHeartMetricsInput, IngestHeartMetricsOutput> UseCase
);

public static class IngestHeartMetricsController
{
    public static async Task<Ok<HealthIngestOutput>> Invoke([AsParameters] IngestHeartMetricsRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new IngestHeartMetricsInput([.. request.Records.Select(r => new HeartMetricsRecordInput(r.Source, r.ExternalId, r.Date, r.RestingHr, r.HrvRmssdMs, r.SpO2Pct, r.RespiratoryRate, r.SkinTempDeltaC))]), ct);
        return TypedResults.Ok(output.Result);
    }
}
