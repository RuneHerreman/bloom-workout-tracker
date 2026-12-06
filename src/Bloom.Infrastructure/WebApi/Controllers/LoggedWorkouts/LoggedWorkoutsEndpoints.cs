using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public static class LoggedWorkoutsEndpoints
{
    public static RouteGroupBuilder MapLoggedWorkoutsEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder logGroup = app.MapGroup("/logs")
            .WithTags("Logs")
            .RequireAuthorization();

        logGroup.MapGet("", GetUserLoggedWorkoutsController.Invoke)
            .WithName(nameof(GetUserLoggedWorkoutsController))
            .WithDescription("Get workout logs for the authenticated user. Optionally filter by name, date range (from/to), and gear used.");

        logGroup.MapGet("/{LoggedWorkoutId:guid}", FindLoggedWorkoutByIdController.Invoke)
            .WithName(nameof(FindLoggedWorkoutByIdController))
            .WithDescription("Find a workout log by its unique identifier.");

        logGroup.MapPost("", CreateLoggedWorkoutController.Invoke)
            .WithName(nameof(CreateLoggedWorkoutController))
            .WithDescription("Create a new workout log.");

        logGroup.MapGet("/imports", ListImportBatchesController.Invoke)
            .WithName(nameof(ListImportBatchesController))
            .WithDescription("Your import history, newest first.");

        logGroup.MapPost("/imports/{ImportBatchId:guid}/undo", UndoImportBatchController.Invoke)
            .WithName(nameof(UndoImportBatchController))
            .WithDescription("Undo an import: removes its workouts and templates, and the exercises it created unless they're used elsewhere.");

        logGroup.MapPost("/import", ImportLoggedWorkoutsController.Invoke)
            .WithName(nameof(ImportLoggedWorkoutsController))
            .WithDescription("Import many workout logs at once (e.g. from a Bloom export). Workouts you already have are skipped; invalid ones are reported per workout.");

        logGroup.MapPut("/{LoggedWorkoutId:guid}", UpdateLoggedWorkoutController.Invoke)
            .WithName(nameof(UpdateLoggedWorkoutController))
            .WithDescription("Update an existing workout log by id (full overwrite).");

        logGroup.MapPut("/{LoggedWorkoutId:guid}/session-rpe", RateLoggedWorkoutSessionController.Invoke)
            .WithName(nameof(RateLoggedWorkoutSessionController))
            .WithDescription("Rate how hard a whole session felt (Foster CR-10, 0-10). A null sessionRpe clears the rating.");

        logGroup.MapDelete("/{LoggedWorkoutId:guid}", DeleteLoggedWorkoutController.Invoke)
            .WithName(nameof(DeleteLoggedWorkoutController))
            .WithDescription("Delete a workout log by id.");

        logGroup.MapGet("/pr", GetLoggedExercisePrsController.Invoke)
            .WithName(nameof(GetLoggedExercisePrsController))
            .WithDescription("Get personal records (max weight per exercise) for all logged exercises. Optionally filter by name, type, or target muscle group.");

        logGroup.MapGet("/volume", GetLoggedExerciseVolumeController.Invoke)
            .WithName(nameof(GetLoggedExerciseVolumeController))
            .WithDescription("Get monthly max weight per exercise for all logged exercises. Optionally filter by name, type, target muscle group, and date range.");

        return logGroup;
    }
}
