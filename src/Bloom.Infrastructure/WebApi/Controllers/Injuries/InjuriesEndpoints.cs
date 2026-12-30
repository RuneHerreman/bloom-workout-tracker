using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

public static class InjuriesEndpoints
{
    public static RouteGroupBuilder MapInjuriesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder injuries = app.MapGroup("/injuries")
            .WithTags("Injuries")
            .RequireAuthorization();

        injuries.MapGet("/", GetInjuriesController.Invoke)
            .WithName(nameof(GetInjuriesController))
            .WithDescription("Every injury, the latest first, with the exercises to avoid; empty when Sick days and injuries are switched off.");

        injuries.MapGet("/suggestions", SuggestInjuryExercisesController.Invoke)
            .WithName(nameof(SuggestInjuryExercisesController))
            .WithDescription("Which of the user's exercises an injured area probably affects: a starting list, for the user to correct.");

        injuries.MapPost("/", CreateInjuryController.Invoke)
            .WithName(nameof(CreateInjuryController))
            .WithDescription("Mark an injury. Without an end it is still there. Several can run at the same time.");

        injuries.MapPut("/{Id:guid}", UpdateInjuryController.Invoke)
            .WithName(nameof(UpdateInjuryController))
            .WithDescription("Change an injury: its area, days or the exercises to avoid. Give it an end when it's over.");

        injuries.MapDelete("/{Id:guid}", DeleteInjuryController.Invoke)
            .WithName(nameof(DeleteInjuryController))
            .WithDescription("Remove an injury, as if it was never marked.");

        return injuries;
    }
}
