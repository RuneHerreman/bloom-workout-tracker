using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioSessions;

public static class CardioSessionEndpoints
{
    public static RouteGroupBuilder MapCardioSessionEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder sessions = app.MapGroup("/cardio-sessions")
            .WithTags("CardioSessions")
            .RequireAuthorization();

        sessions.MapGet("/", ListCardioSessionsController.Invoke)
            .WithName(nameof(ListCardioSessionsController))
            .WithDescription("Your run, ride and swim sessions built from steps.");

        sessions.MapPut("/{Id:guid}", SaveCardioSessionController.Invoke)
            .WithName(nameof(SaveCardioSessionController))
            .WithDescription("Add a cardio session under an id of your own, or change it. Saving the same id again never duplicates.");

        sessions.MapDelete("/{Id:guid}", DeleteCardioSessionController.Invoke)
            .WithName(nameof(DeleteCardioSessionController))
            .WithDescription("Remove a cardio session.");

        return sessions;
    }
}
