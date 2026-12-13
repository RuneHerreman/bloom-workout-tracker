using Bloom.Application.AccessTokens;
using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Ingest;

public static class IngestEndpoints
{
    /// <summary>
    /// Batches of health data pushed by scripts, shortcuts and bridge apps (docs: /docs/ingest). A token needs the
    /// ingest:write scope (read/write tokens can't push here, ingest tokens can't do anything else); a browser session can too.
    /// </summary>
    public static RouteGroupBuilder MapIngestEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder ingestGroup = app.MapGroup("/ingest")
            .WithTags("Ingest")
            .RequireAuthorization()
            .RequireScope(AccessTokenScopeNames.IngestWrite);

        ingestGroup.MapPost("/daily-activity", IngestDailyActivityController.Invoke)
            .WithName(nameof(IngestDailyActivityController))
            .WithDescription("Store up to 1000 days of activity totals (steps, active kcal, distance, floors, active minutes). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/sleep", IngestSleepSessionsController.Invoke)
            .WithName(nameof(IngestSleepSessionsController))
            .WithDescription("Store up to 1000 sleep sessions (start/end with UTC offset, stages, efficiency, score). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/heart", IngestHeartMetricsController.Invoke)
            .WithName(nameof(IngestHeartMetricsController))
            .WithDescription("Store up to 1000 days of heart metrics (resting HR, HRV RMSSD, SpO2, respiratory rate, skin temperature delta). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/body", IngestBodyMeasurementsController.Invoke)
            .WithName(nameof(IngestBodyMeasurementsController))
            .WithDescription("Add up to 1000 weigh-ins to the body log, one per day. Days logged by hand in Bloom win and are skipped; invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/food", IngestFoodEntriesController.Invoke)
            .WithName(nameof(IngestFoodEntriesController))
            .WithDescription("Store up to 1000 food entries (name, loggedAt with UTC offset, kcal and macros). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored. 409 while Nutrition is switched off.");

        return ingestGroup;
    }
}
