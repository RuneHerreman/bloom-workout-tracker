using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Exercises;

public static class ExercisesEndpoints
{
    public static RouteGroupBuilder MapExercisesEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder exerciseGroup = app.MapGroup("/exercises")
            .WithTags("Exercises")
            .RequireAuthorization();

        exerciseGroup.MapGet("/{ExerciseId:guid}", FindExerciseByIdController.Invoke)
            .WithName(nameof(FindExerciseByIdController))
            .WithDescription("Find an exercise by its unique identifier.");

        exerciseGroup.MapGet("/{ExerciseId:guid}/plan", GetExercisePlanController.Invoke)
            .WithName(nameof(GetExercisePlanController))
            .WithDescription("One exercise planned for a session under way: warm-ups and a suggested weight per set from your logs.");

        exerciseGroup.MapPut("/{ExerciseId:guid}/weight-step", SetExerciseWeightStepController.Invoke)
            .WithName(nameof(SetExerciseWeightStepController))
            .WithDescription("Set the step this exercise's suggested weights are rounded to, or null to learn it from your logs.");

        exerciseGroup.MapGet("", SearchExerciseCatalogController.Invoke)
            .WithName(nameof(SearchExerciseCatalogController))
            .WithDescription("Search for exercises based on specified criteria.");

        exerciseGroup.MapPost("", CreateCustomExerciseController.Invoke)
            .WithName(nameof(CreateCustomExerciseController))
            .WithDescription("Create a custom exercise owned by the authenticated user.");

        exerciseGroup.MapPut("/{ExerciseId:guid}", UpdateCustomExerciseController.Invoke)
            .WithName(nameof(UpdateCustomExerciseController))
            .WithDescription("Update a custom exercise owned by the authenticated user (full overwrite).");

        exerciseGroup.MapDelete("/{ExerciseId:guid}", DeleteCustomExerciseController.Invoke)
            .WithName(nameof(DeleteCustomExerciseController))
            .WithDescription("Delete a custom exercise owned by the authenticated user.");

        return exerciseGroup;
    }
}
