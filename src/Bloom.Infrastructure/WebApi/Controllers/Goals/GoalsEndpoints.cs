using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

public static class GoalsEndpoints
{
    public static RouteGroupBuilder MapGoalsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/goals")
            .WithTags("Goals")
            .RequireAuthorization();

        group.MapGet("", GetGoalsController.Invoke)
            .WithName(nameof(GetGoalsController))
            .WithDescription("Your goals with their progress, trend and projected date, oldest first. Null when Goals are switched off.");

        group.MapPost("", CreateGoalController.Invoke)
            .WithName(nameof(CreateGoalController))
            .WithDescription("Sets a goal, starting from what you have logged. 409 when Goals are switched off, as for every change below.");

        group.MapPut("/{Id:guid}/deadline", ExtendGoalController.Invoke)
            .WithName(nameof(ExtendGoalController))
            .WithDescription("Gives a goal a later deadline; a missed one is active again.");

        group.MapPost("/{Id:guid}/archive", ArchiveGoalController.Invoke)
            .WithName(nameof(ArchiveGoalController))
            .WithDescription("Puts a goal away.");

        group.MapPost("/{Id:guid}/seen", MarkGoalSeenController.Invoke)
            .WithName(nameof(MarkGoalSeenController))
            .WithDescription("Marks a reached goal as seen, so it isn't announced again.");

        group.MapDelete("/{Id:guid}", DeleteGoalController.Invoke)
            .WithName(nameof(DeleteGoalController))
            .WithDescription("Deletes a goal for good.");

        return group;
    }
}
