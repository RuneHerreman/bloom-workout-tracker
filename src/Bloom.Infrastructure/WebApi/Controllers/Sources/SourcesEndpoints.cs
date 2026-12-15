using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Sources;

/// <summary>What applies to every connected app at once; each app's own routes (connect, status, "Sync now") stay with it.</summary>
public static class SourcesEndpoints
{
    public static RouteGroupBuilder MapSourcesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/sources")
            .WithTags("Sources");

        group.MapPost("/sync", SyncConnectedSourcesController.Invoke)
            .WithName(nameof(SyncConnectedSourcesController))
            .WithDescription("Bring every connected app up to date (workouts and health data), each only when it is due. The app calls this when it opens or comes back to the front.")
            .RequireAuthorization();

        return group;
    }
}
