using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;

public static class WorkoutTemplatesEndpoints
{
    public static RouteGroupBuilder MapWorkoutTemplatesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder templateGroup = app.MapGroup("/templates")
            .WithTags("Templates")
            .RequireAuthorization();

        templateGroup.MapGet("", GetUserWorkoutTemplatesController.Invoke)
            .WithName(nameof(GetUserWorkoutTemplatesController))
            .WithDescription("Get workout templates for the authenticated user with optional name search.");

        templateGroup.MapGet("/up-next", GetUpNextController.Invoke)
            .WithName(nameof(GetUpNextController))
            .WithDescription("The template to do next: of those whose muscles are rested, the one done longest ago; else the most rested, with when its muscles are ready. Null when Training science is off or no template has exercises.");

        templateGroup.MapGet("/{TemplateId:guid}", FindWorkoutTemplateByIdController.Invoke)
            .WithName(nameof(FindWorkoutTemplateByIdController))
            .WithDescription("Find a workout template by its unique identifier.");

        templateGroup.MapGet("/{TemplateId:guid}/plan", GetSessionPlanController.Invoke)
            .WithName(nameof(GetSessionPlanController))
            .WithDescription("The template as a session on a day, set by set: the running program's week, warm-ups and suggested weights from your logs.");

        templateGroup.MapPost("", CreateWorkoutTemplateController.Invoke)
            .WithName(nameof(CreateWorkoutTemplateController))
            .WithDescription("Create a new workout template.");

        templateGroup.MapPost("/import", ImportSharedTemplateController.Invoke)
            .WithName(nameof(ImportSharedTemplateController))
            .WithDescription("Import a template file shared from another server; preview=true saves nothing.")
            .WithMetadata(new RequestSizeLimitAttribute(256 * 1024));

        templateGroup.MapPut("/{TemplateId:guid}", UpdateWorkoutTemplateController.Invoke)
            .WithName(nameof(UpdateWorkoutTemplateController))
            .WithDescription("Update an existing workout template by id (full overwrite).");

        templateGroup.MapDelete("/{TemplateId:guid}", DeleteWorkoutTemplateController.Invoke)
            .WithName(nameof(DeleteWorkoutTemplateController))
            .WithDescription("Delete a workout template by id.");

        return templateGroup;
    }
}
