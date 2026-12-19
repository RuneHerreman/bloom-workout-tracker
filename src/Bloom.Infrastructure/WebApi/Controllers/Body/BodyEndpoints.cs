using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Body;

public static class BodyEndpoints
{
    public static RouteGroupBuilder MapBodyEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder bodyGroup = app.MapGroup("/body")
            .WithTags("Body")
            .RequireAuthorization();

        bodyGroup.MapGet("", ListBodyMeasurementsController.Invoke)
            .WithName(nameof(ListBodyMeasurementsController))
            .WithDescription("The authenticated user's body log (weight, body fat), oldest first. Optional from/to dates (inclusive).");

        bodyGroup.MapGet("/noise", GetWeightNoiseController.Invoke)
            .WithName(nameof(GetWeightNoiseController))
            .WithDescription("How big a weight change has to be to stand out from the person's day-to-day noise (null when Insights is off or there are fewer than 8 weigh-ins in 90 days).");

        bodyGroup.MapPut("/{Date}", LogBodyMeasurementController.Invoke)
            .WithName(nameof(LogBodyMeasurementController))
            .WithDescription("Log a weigh-in for a day (yyyy-MM-dd). Creates or updates that day; leaving out bodyFatPct keeps the day's existing reading.");

        bodyGroup.MapDelete("/{Date}", DeleteBodyMeasurementController.Invoke)
            .WithName(nameof(DeleteBodyMeasurementController))
            .WithDescription("Remove a day (yyyy-MM-dd) from the body log.");

        return bodyGroup;
    }
}
