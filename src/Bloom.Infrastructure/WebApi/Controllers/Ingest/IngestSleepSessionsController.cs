using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

/// <param name="Start">With UTC offset, e.g. 2026-12-04T23:30:00+01:00.</param>
/// <param name="End">With UTC offset; its offset decides the local date you woke up on.</param>
/// <param name="AsleepMin">Defaults to light + deep + REM, or the session minus time awake.</param>
public sealed record SleepSessionRecordBody(
    DateTimeOffset Start,
    DateTimeOffset End,
    string? Source = null,
    string? ExternalId = null,
    int? AsleepMin = null,
    int? AwakeMin = null,
    int? LightMin = null,
    int? DeepMin = null,
    int? RemMin = null,
    decimal? EfficiencyPct = null,
    int? Score = null
);

/// <summary>
/// The batch is a bare JSON array. Each record is validated by the domain, not here, so one bad record is reported
/// by index instead of rejecting the whole batch.
/// </summary>
public sealed record IngestSleepSessionsRequest(
    [FromBody][property: Required, MaxLength(HealthIngestLimits.MaxRecords)] List<SleepSessionRecordBody> Records,
    [FromServices] IUseCase<IngestSleepSessionsInput, IngestSleepSessionsOutput> UseCase
);

public static class IngestSleepSessionsController
{
    public static async Task<Ok<HealthIngestOutput>> Invoke([AsParameters] IngestSleepSessionsRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new IngestSleepSessionsInput([.. request.Records.Select(r => new SleepSessionRecordInput(r.Source, r.ExternalId, r.Start, r.End, r.AsleepMin, r.AwakeMin, r.LightMin, r.DeepMin, r.RemMin, r.EfficiencyPct, r.Score))]), ct);
        return TypedResults.Ok(output.Result);
    }
}
