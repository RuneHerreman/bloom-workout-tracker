using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public static class GoogleHealthEndpoints
{
    public static RouteGroupBuilder MapGoogleHealthEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/google-health")
            .WithTags("Google Health")
            .RequireAuthorization();

        group.MapGet("/status", GetGoogleHealthStatusController.Invoke)
            .WithName(nameof(GetGoogleHealthStatusController))
            .WithDescription("Whether Google Health can be connected on this instance, is connected, when it last synced and whether new data arrives by webhook.");

        group.MapGet("/auth-url", GetGoogleHealthAuthUrlController.Invoke)
            .WithName(nameof(GetGoogleHealthAuthUrlController))
            .WithDescription("The Google consent URL for reading steps, sleep and heart metrics.")
            .SessionOnly();

        group.MapGet("/callback", GoogleHealthCallbackController.Invoke)
            .WithName(nameof(GoogleHealthCallbackController))
            .WithDescription("Google's OAuth redirect: stores the connection, queues the import of all data and redirects to the profile.")
            .SessionOnly();

        group.MapPost("/sync", SyncGoogleHealthController.Invoke)
            .WithName(nameof(SyncGoogleHealthController))
            .WithDescription("Import what is new in Google Health since the last sync.");

        group.MapPut("/exercise-rules", SetGoogleExerciseRulesController.Invoke)
            .WithName(nameof(SetGoogleExerciseRulesController))
            .WithDescription("What happens to the workouts Google Health reports: wait in the activity inbox, be logged when they match the rules, or not be fetched.");

        group.MapDelete("/disconnect", DisconnectGoogleHealthController.Invoke)
            .WithName(nameof(DisconnectGoogleHealthController))
            .WithDescription("Remove the webhook subscription and stored tokens. Imported data stays unless deleteData=true.")
            .SessionOnly();

        return group;
    }
}
