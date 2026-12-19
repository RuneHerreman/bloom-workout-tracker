using System.ComponentModel;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.LoggedWorkouts;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

public sealed record McpSet(
    string? Marker, int? Reps, int? Rir, decimal? Weight, string? WeightUnit, decimal? TotalLoadKg,
    decimal? Distance, string? DistanceUnit, int? DurationSeconds);

public sealed record McpExercise(string Name, string? Note, IReadOnlyList<McpSet> Sets);

public sealed record McpWorkout(Guid Id, DateTime LoggedAt, string Name, string? Note, int? SessionRpe, IReadOnlyList<McpExercise> Exercises);

public sealed record McpExerciseMatch(Guid Id, string Name, string Type, IReadOnlyList<string> Muscles, IReadOnlyList<string> MainMuscles);

public sealed record McpExerciseMatches(IReadOnlyList<McpExerciseMatch> Exercises, int Total);

/// <summary>Read-only MCP tools for training (#70). A driving adapter like a controller: it only calls use cases.</summary>
[McpServerToolType]
public sealed class WorkoutTools
{
    private const int MaxResults = 100;

    [McpServerTool(Name = "list_workouts", ReadOnly = true), Description(
        "The user's logged workouts, newest first, in short: exercise names, sets, volume, distance. Use get_workout for the sets of one.")]
    public static Task<ListWorkoutSummariesOutput> List(
        IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> list,
        [Description("First day, yyyy-MM-dd.")] string? from = null,
        [Description("Last day, yyyy-MM-dd.")] string? to = null,
        [Description("Only workouts with this kind of exercise: Strength, Cardio or Plyometric.")] string? type = null,
        [Description("How many at most (1-100).")] int limit = 20,
        CancellationToken ct = default) =>
        list.Execute(new ListWorkoutSummariesInput(
            McpArguments.OptionalDate(from), McpArguments.OptionalDate(to), type, McpArguments.Limit(limit, MaxResults)), ct);

    [McpServerTool(Name = "get_workout", ReadOnly = true), Description("One workout with every exercise and set.")]
    public static async Task<McpWorkout> Get(
        IUseCase<FindLoggedWorkoutByIdInput, FindLoggedWorkoutByIdOutput> find,
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        [Description("The workout's id, from list_workouts or get_exercise_history.")] Guid id,
        CancellationToken ct)
    {
        var log = (await find.Execute(new FindLoggedWorkoutByIdInput(id), ct)).Log;
        var names = (await catalog.Execute(new SearchExerciseCatalogInput(null, null, null), ct)).Exercises
            .ToDictionary(e => e.Id, e => e.Name);

        return new McpWorkout(log.Id, log.LoggedAt, log.Name, log.Note, log.SessionRpe,
            log.LoggedExercises.OrderBy(e => e.Order).Select(e => new McpExercise(
                names.GetValueOrDefault(e.ExerciseId, "Unknown exercise"), e.Note,
                e.Sets.OrderBy(s => s.Order).Select(ToSet).ToList())).ToList());
    }

    [McpServerTool(Name = "get_exercise_history", ReadOnly = true), Description(
        "The sessions of one exercise, newest first, each with its top set and estimated 1RM (kg). " +
        "When the name is unclear, the candidates come back instead.")]
    public static Task<GetExerciseHistoryOutput> History(
        IUseCase<GetExerciseHistoryInput, GetExerciseHistoryOutput> history,
        [Description("The exercise's name, for example 'Back Squat' or 'Bench Press'.")] string exercise,
        [Description("How many sessions at most (1-100).")] int limit = 20,
        CancellationToken ct = default) =>
        history.Execute(new GetExerciseHistoryInput(exercise, McpArguments.Limit(limit, MaxResults)), ct);

    [McpServerTool(Name = "get_prs", ReadOnly = true), Description("Personal records: the most weight lifted per exercise.")]
    public static Task<GetLoggedExercisePrsOutput> Prs(
        IUseCase<GetLoggedExercisePrsInput, GetLoggedExercisePrsOutput> prs,
        [Description("Only exercises whose name contains this.")] string? exercise = null,
        CancellationToken ct = default) =>
        prs.Execute(new GetLoggedExercisePrsInput(exercise, null, null), ct);

    [McpServerTool(Name = "search_exercises", ReadOnly = true), Description("Find exercises by name, to learn what they're called in Bloom.")]
    public static async Task<McpExerciseMatches> Search(
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        [Description("Part of the name.")] string q,
        CancellationToken ct)
    {
        var found = (await catalog.Execute(new SearchExerciseCatalogInput(q, null, null), ct)).Exercises;
        return new McpExerciseMatches(
            found.OrderBy(e => e.Name.Length).ThenBy(e => e.Name, StringComparer.OrdinalIgnoreCase).Take(25)
                .Select(e => new McpExerciseMatch(e.Id, e.Name, e.Type, e.TargetMuscles.Select(m => m.Value).ToList(), e.TargetMuscles.Where(m => m.IsMain).Select(m => m.Value).ToList()))
                .ToList(),
            found.Count);
    }

    private static McpSet ToSet(LoggedSetData s) => new(
        s.Marker?.ToString(), s.Reps, s.Rir, s.Weight?.Value, s.Weight?.Unit.ToString(), s.LoadKg,
        s.Distance?.Value, s.Distance?.Unit.ToString(), (int?)s.Duration?.TotalSeconds);
}
