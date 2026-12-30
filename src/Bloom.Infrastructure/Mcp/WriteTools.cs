using System.ComponentModel;
using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// MCP tools that log training and body weight (#71); food has its own. They add or update, never delete. The write
/// scope is asked by the call filter in <see cref="BloomMcp"/>.
/// </summary>
[McpServerToolType]
public sealed class WriteTools
{
    [McpServerTool(Name = "log_workout", Destructive = false), Description(
        "Log a workout. Give each exercise by name with its sets, one entry per set ('3x8 at 80' is three sets). " +
        "When a name is unclear nothing is logged and the candidates come back.")]
    public static Task<LogWorkoutByNameOutput> Log(
        IUseCase<LogWorkoutByNameInput, LogWorkoutByNameOutput> log,
        NamedExerciseRequest[] exercises,
        [Description("The workout's name; 'Workout' when left out.")] string? name = null,
        string? note = null,
        [Description("When it was done, ISO 8601 with the user's UTC offset, such as 2026-12-13T18:30+01:00. Now when left out.")] string? at = null,
        [Description("How hard the session felt, 0-10.")] int? sessionRpe = null,
        [Description(McpArguments.KindHelp + " Workout when left out.")] string? kind = null,
        CancellationToken ct = default) =>
        log.Execute(new LogWorkoutByNameInput(exercises, name, note, McpArguments.Moment(at)?.UtcDateTime, sessionRpe,
            McpArguments.Kind(kind) ?? WorkoutKind.Workout), ct);

    [McpServerTool(Name = "log_sets", Destructive = false), McpMeta("ui", JsonValue = McpApps.SetLoggerUi), McpMeta("ui/resourceUri", McpApps.SetLogger), Description(
        "Log a few sets at a time while training. They go on the given workout, or on today's workout (started when there is none), " +
        "after the sets already there; an exercise that is already in it gets them on its end. When a name is unclear nothing is logged and the candidates come back.")]
    public static Task<AddSetsToWorkoutOutput> Sets(
        IUseCase<AddSetsToWorkoutInput, AddSetsToWorkoutOutput> add,
        NamedExerciseRequest[] exercises,
        [Description("The workout's id, from list_workouts or an earlier log_sets; today's workout when left out.")] Guid? workoutId = null,
        [Description("The name of the workout when one is started; 'Workout' when left out.")] string? name = null,
        CancellationToken ct = default) =>
        add.Execute(new AddSetsToWorkoutInput(exercises, DateOnly.FromDateTime(DateTime.UtcNow), workoutId, name), ct);

    [McpServerTool(Name = "undo_last_set", Destructive = true), Description(
        "Take the set that was logged last off a workout (today's when no id is given), for when the wrong one was logged.")]
    public static Task<UndoLastSetOutput> Undo(
        IUseCase<UndoLastSetInput, UndoLastSetOutput> undo,
        [Description("The workout's id; today's workout when left out.")] Guid? workoutId = null,
        CancellationToken ct = default) =>
        undo.Execute(new UndoLastSetInput(DateOnly.FromDateTime(DateTime.UtcNow), workoutId), ct);

    [McpServerTool(Name = "log_body_weight", Destructive = true, Idempotent = true), Description(
        "Log body weight in kg for a day. A day has one weigh-in, so logging it again replaces the weight.")]
    public static Task<LogBodyMeasurementOutput> Weigh(
        IUseCase<LogBodyMeasurementInput, LogBodyMeasurementOutput> log,
        decimal weightKg,
        [Description("yyyy-MM-dd, the user's local date; today when left out.")] string? date = null,
        decimal? bodyFatPct = null,
        CancellationToken ct = default) =>
        log.Execute(new LogBodyMeasurementInput(
            McpArguments.OptionalDate(date) ?? DateOnly.FromDateTime(DateTime.UtcNow), weightKg, bodyFatPct), ct);

    [McpServerTool(Name = "add_workout_note", Destructive = false), Description(
        "Add a note to a logged workout. What was already written stays.")]
    public static Task<AddWorkoutNoteOutput> Note(
        IUseCase<AddWorkoutNoteInput, AddWorkoutNoteOutput> add,
        [Description("The workout's id, from list_workouts.")] Guid workoutId,
        string note,
        CancellationToken ct) =>
        add.Execute(new AddWorkoutNoteInput(workoutId, note), ct);
}
