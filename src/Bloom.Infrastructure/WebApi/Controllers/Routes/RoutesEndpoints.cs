using Bloom.Application.Routes;
using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

public static class RoutesEndpoints
{
    public static RouteGroupBuilder MapRoutesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder routeGroup = app.MapGroup("/routes")
            .WithTags("Routes")
            .RequireAuthorization();

        routeGroup.MapGet("/polylines", GetRoutePolylinesController.Invoke)
            .WithName(nameof(GetRoutePolylinesController))
            .WithDescription("Simplified tracks (encoded polylines) of your GPS activities between from and to (inclusive, yyyy-MM-dd), optionally for one sport, for heatmaps.");

        routeGroup.MapGet("/best-efforts", GetBestEffortsController.Invoke)
            .WithName(nameof(GetBestEffortsController))
            .WithDescription("The user's personal records over all activities: fastest 400 m, 1 k, 5 k, 10 k, half and full marathon, best 5/20/60-minute power or speed, with how each record progressed.");

        routeGroup.MapGet("/{WorkoutId:guid}/best-efforts", GetRouteBestEffortsController.Invoke)
            .WithName(nameof(GetRouteBestEffortsController))
            .WithDescription("The fastest stretches inside one activity (where they start, how long they took), flagged as PR where they beat every earlier effort. The route id is the workout id.");

        routeGroup.MapGet("/{WorkoutId:guid}/streams", GetRouteStreamsController.Invoke)
            .WithName(nameof(GetRouteStreamsController))
            .WithDescription("Stats and resampled streams (distance, time, position, elevation, heart rate, cadence, power, speed) of a workout's route. The route id is the workout id.");

        routeGroup.MapPost("/files", ReadTrackFileController.Invoke)
            .WithName(nameof(ReadTrackFileController))
            .Accepts<Stream>("application/octet-stream")
            .WithMetadata(new RequestSizeLimitAttribute(TrackUpload.MaxBytes))
            .WithDescription("Read a FIT file (the raw file as the body: .fit, .fit.gz or a zip with one FIT file): what is in it, the form to save it in as an exercise's gpxData, and the logs that may already be this activity. Saves nothing. 422 with the reason when it can't be read; 409 while Cardio & routes is off.");

        routeGroup.MapPut("/{WorkoutId:guid}/file", AddTrackFileController.Invoke)
            .WithName(nameof(AddTrackFileController))
            .WithDescription("Put a file that was read on an existing log's one cardio exercise. Never replaces a file (409); the same file again changes nothing.");

        routeGroup.MapPut("/{WorkoutId:guid}/heart-rate/gap-fill", SetRouteHeartRateGapFillController.Invoke)
            .WithName(nameof(SetRouteHeartRateGapFillController))
            .WithDescription("Fills the gaps in one activity's own heart rate from the heart rate stored from your watch (fill true), or takes the filled points out again (false). The choice sticks to the activity.");

        return routeGroup;
    }
}
