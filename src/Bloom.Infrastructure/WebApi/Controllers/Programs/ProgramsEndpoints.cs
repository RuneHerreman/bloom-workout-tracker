using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

public static class ProgramsEndpoints
{
    public static RouteGroupBuilder MapProgramsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder programs = app.MapGroup("/programs")
            .WithTags("Programs")
            .RequireAuthorization();

        programs.MapGet("/", ListProgramsController.Invoke)
            .WithName(nameof(ListProgramsController))
            .WithDescription("The user's training programs, by name.");

        programs.MapPost("/", CreateProgramController.Invoke)
            .WithName(nameof(CreateProgramController))
            .WithDescription("A new program: templates on weekdays and what each week changes. Not started yet.");

        programs.MapPut("/{Id:guid}", UpdateProgramController.Invoke)
            .WithName(nameof(UpdateProgramController))
            .WithDescription("Change a program's name, days and weeks.");

        programs.MapDelete("/{Id:guid}", DeleteProgramController.Invoke)
            .WithName(nameof(DeleteProgramController))
            .WithDescription("Remove a program. Templates and logged workouts stay.");

        programs.MapPut("/{Id:guid}/start", SetProgramStartController.Invoke)
            .WithName(nameof(SetProgramStartController))
            .WithDescription("Start a program on a date, stopping the one that ran; a null date stops it.");

        programs.MapPut("/{Id:guid}/days/{Date}", MoveProgramWorkoutController.Invoke)
            .WithName(nameof(MoveProgramWorkoutController))
            .WithDescription("Move the workout planned on a date to another day of that week, or skip it.");

        programs.MapPut("/{Id:guid}/days/{Date}/workout", LinkProgramWorkoutController.Invoke)
            .WithName(nameof(LinkProgramWorkoutController))
            .WithDescription("Say which logged workout did the one planned on a date; null = none of them.");

        programs.MapPost("/{Id:guid}/skip", SkipProgramWorkoutsController.Invoke)
            .WithName(nameof(SkipProgramWorkoutsController))
            .WithDescription("Skip the workouts planned on these dates because of being sick; ending the sick period brings back those still to come.");

        return programs;
    }
}
