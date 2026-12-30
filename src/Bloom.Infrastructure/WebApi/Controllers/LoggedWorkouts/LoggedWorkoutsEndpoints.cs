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
            .WithDescription("Get workout logs for the authenticated user. Optionally filter by name, date range (from/to), gear used, and kind (workouts only when left out; Everyday or All).");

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

        logGroup.MapPut("/{LoggedWorkoutId:guid}/kind", SetWorkoutKindController.Invoke)
            .WithName(nameof(SetWorkoutKindController))
            .WithDescription("Switch a log between a workout and everyday activity, which never counts as a workout.");

        logGroup.MapGet("/{LoggedWorkoutId:guid}/heart-rate", GetWorkoutHeartRateController.Invoke)
            .WithName(nameof(GetWorkoutHeartRateController))
            .WithDescription("Heart rate during the workout's device recording (merged from the inbox), from your stored heart-rate samples.");

        logGroup.MapPut("/{LoggedWorkoutId:guid}/heart-rate/peaks", ConfirmSetHeartRatePeaksController.Invoke)
            .WithName(nameof(ConfirmSetHeartRatePeaksController))
            .WithDescription("Save which peak of the workout's recording belongs to which set; the list replaces the last one.");

        logGroup.MapPost("/delete", DeleteLoggedWorkoutsController.Invoke)
            .WithName(nameof(DeleteLoggedWorkoutsController))
            .WithDescription("Delete many of your workout logs at once (up to 1000); ids that aren't yours or are already gone are skipped.");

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
