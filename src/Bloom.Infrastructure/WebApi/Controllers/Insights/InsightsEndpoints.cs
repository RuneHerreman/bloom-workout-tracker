using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

public static class InsightsEndpoints
{
    public static RouteGroupBuilder MapInsightsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/insights")
            .WithTags("Insights")
            .RequireAuthorization();

        group.MapGet("/overview", GetInsightsOverviewController.Invoke)
            .WithName(nameof(GetInsightsOverviewController))
            .WithDescription("Everything the Insights index tiles draw, in one call: short series of training, body, cardio, health and food. A section is null when its module or setting is switched off (and isn't worked out).");

        group.MapGet("/vo2-max-estimate", GetVo2MaxEstimateController.Invoke)
            .WithName(nameof(GetVo2MaxEstimateController))
            .WithDescription("VO2 max estimated from the best run efforts of 3 km and up in the last 90 days (see /methods#vo2max). No estimate when a watch value exists in those days, or when the setting or Cardio is switched off.");

        group.MapGet("/training", GetTrainingSeriesController.Invoke)
            .WithName(nameof(GetTrainingSeriesController))
            .WithDescription("Workouts, active days, working sets, volume, average reps in reserve and records per day, week or month (UTC days, weeks from Monday).");

        group.MapGet("/exercises", GetExerciseSeriesController.Invoke)
            .WithName(nameof(GetExerciseSeriesController))
            .WithDescription("Sets, volume, distance, time, pace and sessions of one exercise (default: the one done most) or of all strength or cardio, per day, week or month, with training and everyday activity apart.");

        group.MapGet("/lifts", GetLiftSeriesController.Invoke)
            .WithName(nameof(GetLiftSeriesController))
            .WithDescription("Estimated 1RM per session of one lift (default: the most trained), plus a summary of every lift trained in the period.");

        group.MapGet("/muscles", GetMuscleSeriesController.Invoke)
            .WithName(nameof(GetMuscleSeriesController))
            .WithDescription("Working sets per body area per day, week or month for one area (default: the most trained), plus every area's total.");

        group.MapGet("/cardio", GetCardioSeriesController.Invoke)
            .WithName(nameof(GetCardioSeriesController))
            .WithDescription("Cardio sessions, distance, time and pace per day, week or month, for one activity or all, plus every activity's total and the sessions.");

        group.MapGet("/associations", GetAssociationsController.Invoke)
            .WithName(nameof(GetAssociationsController))
            .WithDescription("What is linked to how you perform in your own data of the last year: only effects that hold up statistically (see /methods#insights). Associations, not causes. Null when Training science or Insights is switched off.");

        group.MapPut("/associations/feedback", SaveInsightFeedbackController.Invoke)
            .WithName(nameof(SaveInsightFeedbackController))
            .WithDescription("Say whether an insight is useful, or dismiss it: it stays hidden until its effect moves out of the interval it has now. Replaces earlier feedback on it.");

        group.MapGet("/workouts/{workoutId:guid}", GetWorkoutInsightController.Invoke)
            .WithName(nameof(GetWorkoutInsightController))
            .WithDescription("How a session's main lift went against the trend of the weeks before it. Null when there's too little to go by, or when Training science or Insights is switched off.");

        return group;
    }
}
