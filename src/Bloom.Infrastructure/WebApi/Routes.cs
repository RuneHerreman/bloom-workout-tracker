using Bloom.Infrastructure.Mcp;
using Bloom.Infrastructure.WebApi.Controllers.AccessTokens;
using Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;
using Bloom.Infrastructure.WebApi.Controllers.Body;
using Bloom.Infrastructure.WebApi.Controllers.CardioFuel;
using Bloom.Infrastructure.WebApi.Controllers.Emailing;
using Bloom.Infrastructure.WebApi.Controllers.Exercises;
using Bloom.Infrastructure.WebApi.Controllers.Goals;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;
using Bloom.Infrastructure.WebApi.Controllers.Health;
using Bloom.Infrastructure.WebApi.Controllers.Ingest;
using Bloom.Infrastructure.WebApi.Controllers.Injuries;
using Bloom.Infrastructure.WebApi.Controllers.Insights;
using Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;
using Bloom.Infrastructure.WebApi.Controllers.Leaderboard;
using Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;
using Bloom.Infrastructure.WebApi.Controllers.Nutrition;
using Bloom.Infrastructure.WebApi.Controllers.Predictions;
using Bloom.Infrastructure.WebApi.Controllers.Programs;
using Bloom.Infrastructure.WebApi.Controllers.Reviews;
using Bloom.Infrastructure.WebApi.Controllers.Routes;
using Bloom.Infrastructure.WebApi.Controllers.SickDays;
using Bloom.Infrastructure.WebApi.Controllers.Sources;
using Bloom.Infrastructure.WebApi.Controllers.Strava;
using Bloom.Infrastructure.WebApi.Controllers.TrainingLoad;
using Bloom.Infrastructure.WebApi.Controllers.Users;
using Bloom.Infrastructure.WebApi.Controllers.Webhooks;
using Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi;

/// <summary>Shared setup only: each feature maps its own endpoints in <c>Controllers/&lt;Feature&gt;/&lt;Feature&gt;Endpoints.cs</c>.</summary>
public static class Routes
{
    public static IEndpointRouteBuilder MapRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder webApi = app.MapGroup("/api");

        webApi.MapUsersEndpoints();
        webApi.MapAccessTokensEndpoints();
        webApi.MapExercisesEndpoints();
        webApi.MapWorkoutTemplatesEndpoints();
        webApi.MapLoggedWorkoutsEndpoints();
        webApi.MapEmailingEndpoints();
        webApi.MapStravaEndpoints();
        webApi.MapGoogleHealthEndpoints();
        webApi.MapIntervalsIcuEndpoints();
        webApi.MapSourcesEndpoints();
        webApi.MapActivityInboxEndpoints();
        webApi.MapLeaderboardEndpoints();
        webApi.MapReviewsEndpoints();
        webApi.MapInsightsEndpoints();
        webApi.MapPredictionsEndpoints();
        webApi.MapBodyEndpoints();
        webApi.MapNutritionEndpoints();
        webApi.MapIngestEndpoints();
        webApi.MapHealthEndpoints();
        webApi.MapRoutesEndpoints();
        webApi.MapTrainingLoadEndpoints();
        webApi.MapGoalsEndpoints();
        webApi.MapProgramsEndpoints();
        webApi.MapSickDaysEndpoints();
        webApi.MapInjuriesEndpoints();
        webApi.MapCardioFuelEndpoints();
        webApi.MapBloomMcp();

        app.MapWebhooksEndpoints();

        return app;
    }
}
