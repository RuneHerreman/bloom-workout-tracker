using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

/// <summary>One weigh-in. The body log has one entry per day, so the date is the key.</summary>
public sealed record BodyMeasurementRecordBody(DateOnly Date, decimal WeightKg, decimal? BodyFatPct = null);

/// <summary>
/// The batch is a bare JSON array. Each record is validated by the domain, not here, so one bad record is reported
/// by index instead of rejecting the whole batch.
/// </summary>
public sealed record IngestBodyMeasurementsRequest(
    [FromBody][property: Required, MaxLength(HealthIngestLimits.MaxRecords)] List<BodyMeasurementRecordBody> Records,
    [FromServices] IUseCase<IngestBodyMeasurementsInput, IngestBodyMeasurementsOutput> UseCase
);

public static class IngestBodyMeasurementsController
{
    public static async Task<Ok<HealthIngestOutput>> Invoke([AsParameters] IngestBodyMeasurementsRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new IngestBodyMeasurementsInput([.. request.Records.Select(r => new BodyMeasurementRecordInput(r.Date, r.WeightKg, r.BodyFatPct))]), ct);
        return TypedResults.Ok(output.Result);
    }
}
