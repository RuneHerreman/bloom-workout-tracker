using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Predictions;

public static class PredictionsEndpoints
{
    public static RouteGroupBuilder MapPredictionsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/predictions")
            .WithTags("Predictions")
            .RequireAuthorization();

        group.MapGet("/races", GetRacePredictionsController.Invoke)
            .WithName(nameof(GetRacePredictionsController))
            .WithDescription("Race times (5 km to marathon) predicted from your best efforts of the last 12 weeks, with a range. Null when Predictions or Cardio are switched off or there's nothing to go by.");

        group.MapGet("/critical-speed", GetCriticalSpeedController.Invoke)
            .WithName(nameof(GetCriticalSpeedController))
            .WithDescription("Critical speed (as a pace) and D′ from your best efforts of 2 to 15 minutes in the last 12 weeks, how steady the fit is, and how it compared with Riegel on your 5 and 10 km records. Gap says what is missing when there is no fit. Nothing when Predictions or Cardio are switched off.");

        group.MapGet("/lifts/{ExerciseId:guid}", GetLiftPredictionController.Invoke)
            .WithName(nameof(GetLiftPredictionController))
            .WithDescription("One lift's estimated 1RM for the next 12 weeks with an 80% range, and how far off such predictions were in the past. Null when Predictions are switched off or there's too little history.");

        return group;
    }
}
