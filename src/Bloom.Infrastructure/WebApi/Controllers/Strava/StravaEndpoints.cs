using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

public static class StravaEndpoints
{
    public static RouteGroupBuilder MapStravaEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder stravaGroup = app.MapGroup("/strava")
            .WithTags("Strava");

        stravaGroup.MapGet("/status", GetStravaStatusController.Invoke)
            .WithName(nameof(GetStravaStatusController))
            .WithDescription("Get the current user's Strava connection status.")
            .RequireAuthorization();

        stravaGroup.MapGet("/auth-url", GetStravaAuthUrlController.Invoke)
            .WithName(nameof(GetStravaAuthUrlController))
            .WithDescription("Get the Strava OAuth authorization URL.")
            .RequireAuthorization();

        stravaGroup.MapGet("/callback", StravaCallbackController.Invoke)
            .WithName(nameof(StravaCallbackController))
            .WithDescription("Handle the Strava OAuth callback and store tokens.")
            .RequireAuthorization();

        stravaGroup.MapDelete("/disconnect", DisconnectStravaController.Invoke)
            .WithName(nameof(DisconnectStravaController))
            .WithDescription("Disconnect Strava from the current user's account.")
            .RequireAuthorization();

        stravaGroup.MapPost("/import", ImportStravaHistoryController.Invoke)
            .WithName(nameof(ImportStravaHistoryController))
            .WithDescription("Import all historical Strava activities as workout logs.")
            .RequireAuthorization();

        stravaGroup.MapPost("/sync", SyncStravaController.Invoke)
            .WithName(nameof(SyncStravaController))
            .WithDescription("Sync new Strava activities since the last sync.")
            .RequireAuthorization();

        stravaGroup.MapPut("/inbox-rules", SetStravaInboxRulesController.Invoke)
            .WithName(nameof(SetStravaInboxRulesController))
            .WithDescription("Set what happens to the activities Strava reports: wait in the inbox, log by rules, or don't fetch.")
            .RequireAuthorization();

        return stravaGroup;
    }
}
