using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

public static class HealthEndpoints
{
    public static RouteGroupBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder healthGroup = app.MapGroup("/health")
            .WithTags("Health")
            .RequireAuthorization();

        healthGroup.MapGet("", GetHealthDataController.Invoke)
            .WithName(nameof(GetHealthDataController))
            .WithDescription("Steps, sleep and heart metrics between from and to (inclusive, yyyy-MM-dd), one source per day: when several report the same day the preferred one is returned.");

        healthGroup.MapGet("/active-minutes", GetActiveMinutesController.Invoke)
            .WithName(nameof(GetActiveMinutesController))
            .WithDescription("Active minutes per day between from and to (inclusive, yyyy-MM-dd) from the preferred source that has them, split into vigorous and light where the source does, and how many minutes were logged as training and as everyday activity.");

        healthGroup.MapGet("/heart-rate/{date}", GetHeartRateDayController.Invoke)
            .WithName(nameof(GetHeartRateDayController))
            .WithDescription("One local day's heart rate (midnight to midnight in the tz time zone) from the preferred source, averaged per five minutes. Empty when there are no readings.");

        healthGroup.MapGet("/sleep/{date}", GetSleepNightController.Invoke)
            .WithName(nameof(GetSleepNightController))
            .WithDescription("The main sleep that ended on this morning, from the preferred source, with its stages over time. Null when nothing was recorded.");

        healthGroup.MapGet("/sleep-timing", GetSleepTimingController.Invoke)
            .WithName(nameof(GetSleepTimingController))
            .WithDescription("How regular sleep is (Sleep Regularity Index over the last 14 nights, its 14-day trend and the person's own 60-day mean) and social jetlag over the last 4 weeks. Null when Sleep timing or Health data are switched off.");

        healthGroup.MapGet("/lasting-change", GetLastingChangeController.Invoke)
            .WithName(nameof(GetLastingChangeController))
            .WithDescription("The latest day between from and to (inclusive, yyyy-MM-dd) on which a metric moved to another level and stayed there, with the average before and since. Null without one, and when Lasting changes or Health data are switched off.");

        healthGroup.MapGet("/readiness", GetReadinessController.Invoke)
            .WithName(nameof(GetReadinessController))
            .WithDescription("HRV, resting heart rate and sleep over the last 7 days against your own normal range, with the reasons. Null when Training science, Health data or the Readiness card is off.");

        healthGroup.MapGet("/session-readiness", GetSessionReadinessController.Invoke)
            .WithName(nameof(GetSessionReadinessController))
            .WithDescription("Whether to hold back in the session about to start, and why: the measurements and today's check-in, as far as they're switched on.");

        healthGroup.MapPut("/check-in", SaveWellnessCheckInController.Invoke)
            .WithName(nameof(SaveWellnessCheckInController))
            .WithDescription("Stores the readiness check-in of a day; a second one replaces the first. 409 when the check-in is switched off.");

        healthGroup.MapPost("/imports", ImportHealthArchiveController.Invoke)
            .WithName(nameof(ImportHealthArchiveController))
            .Accepts<Stream>("application/zip")
            .WithMetadata(new RequestSizeLimitAttribute(ImportHealthArchiveController.MaxBytes))
            .WithDescription("Upload an Apple Health export.zip or a Google Takeout zip (the raw file as the body). Uploading it again changes nothing. 409 while Health data is off.");

        healthGroup.MapDelete("/imports/{Source}", RemoveHealthArchiveDataController.Invoke)
            .WithName(nameof(RemoveHealthArchiveDataController))
            .WithDescription("Remove everything stored as coming from apple-health or google-takeout (Fitbit).");

        return healthGroup;
    }
}
