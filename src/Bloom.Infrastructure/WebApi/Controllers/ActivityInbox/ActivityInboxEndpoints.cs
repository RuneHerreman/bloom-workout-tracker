using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public static class ActivityInboxEndpoints
{
    public static RouteGroupBuilder MapActivityInboxEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/activity-inbox")
            .WithTags("Activity inbox")
            .RequireAuthorization();

        group.MapGet("", GetActivityInboxController.Invoke)
            .WithName(nameof(GetActivityInboxController))
            .WithDescription("Activities connected apps reported that wait for a decision, newest first, with the workouts logged around the same time.");

        group.MapGet("/everyday-suggestion", GetEverydaySuggestionController.Invoke)
            .WithName(nameof(GetEverydaySuggestionController))
            .WithDescription("A rule worth offering: three or more activities of one app and kind were made everyday by hand. Null when there is none.");

        group.MapPost("/everyday-suggestion", AnswerEverydaySuggestionController.Invoke)
            .WithName(nameof(AnswerEverydaySuggestionController))
            .WithDescription("Answer the suggested rule: accept adds it, otherwise the no is remembered for that app and kind.");

        group.MapPost("/{Id}/accept", AcceptInboxActivityController.Invoke)
            .WithName(nameof(AcceptInboxActivityController))
            .WithDescription("Log the activity as a workout, or as everyday activity with kind=Everyday.");

        group.MapPost("/{Id}/merge", MergeInboxActivityController.Invoke)
            .WithName(nameof(MergeInboxActivityController))
            .WithDescription("Say the activity is a workout already logged: no second workout is made.");

        group.MapPost("/{Id}/dismiss", DismissInboxActivityController.Invoke)
            .WithName(nameof(DismissInboxActivityController))
            .WithDescription("Leave the activity out; it is remembered, so syncing doesn't bring it back.");

        group.MapPost("/{Id}/reopen", ReopenInboxActivityController.Invoke)
            .WithName(nameof(ReopenInboxActivityController))
            .WithDescription("Bring a dismissed activity back: it waits for a decision again.");

        return group;
    }
}
