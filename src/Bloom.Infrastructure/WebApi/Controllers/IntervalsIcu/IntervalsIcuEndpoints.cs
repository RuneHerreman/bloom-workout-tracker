using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public static class IntervalsIcuEndpoints
{
    public static RouteGroupBuilder MapIntervalsIcuEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/intervals-icu")
            .WithTags("intervals.icu")
            .RequireAuthorization();

        group.MapGet("/status", GetIntervalsIcuStatusController.Invoke)
            .WithName(nameof(GetIntervalsIcuStatusController))
            .WithDescription("Whether intervals.icu can be connected on this instance, is connected, and what happens to its activities.");

        group.MapGet("/auth-url", GetIntervalsIcuAuthUrlController.Invoke)
            .WithName(nameof(GetIntervalsIcuAuthUrlController))
            .WithDescription("The intervals.icu consent URL for reading activities and putting planned rides on the calendar.")
            .SessionOnly();

        group.MapPut("/api-key", ConnectIntervalsIcuWithKeyController.Invoke)
            .WithName(nameof(ConnectIntervalsIcuWithKeyController))
            .WithDescription("Connect with the person's own intervals.icu API key, where this instance allows it.")
            .SessionOnly();

        group.MapGet("/callback", IntervalsIcuCallbackController.Invoke)
            .WithName(nameof(IntervalsIcuCallbackController))
            .WithDescription("The OAuth redirect of intervals.icu: stores the connection and redirects to the profile.")
            .SessionOnly();

        group.MapPost("/sync", SyncIntervalsIcuController.Invoke)
            .WithName(nameof(SyncIntervalsIcuController))
            .WithDescription("Import what is new in intervals.icu since the last sync; the first time that is the whole history. Also sends the planned rides of the coming two weeks.");

        group.MapPut("/inbox-rules", SetIntervalsIcuInboxRulesController.Invoke)
            .WithName(nameof(SetIntervalsIcuInboxRulesController))
            .WithDescription("What happens to the activities intervals.icu reports: wait in the inbox, be logged when they match the rules, or not be fetched.");

        group.MapDelete("/disconnect", DisconnectIntervalsIcuController.Invoke)
            .WithName(nameof(DisconnectIntervalsIcuController))
            .WithDescription("Remove the connection and its token. Imported workouts stay.")
            .SessionOnly();

        return group;
    }
}
