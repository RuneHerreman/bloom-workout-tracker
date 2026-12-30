using System.ComponentModel;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Reviews;
using Bloom.Domain.LoggedWorkouts.Enums;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

public sealed record McpSet(
    string? Marker, int? Reps, int? Rir, decimal? Weight, string? WeightUnit, decimal? TotalLoadKg,
    decimal? Distance, string? DistanceUnit, int? DurationSeconds);

public sealed record McpExercise(string Name, string? Note, IReadOnlyList<McpSet> Sets);

public sealed record McpWorkout(Guid Id, DateTime LoggedAt, string Name, string? Note, int? SessionRpe, IReadOnlyList<McpExercise> Exercises, WorkoutKind Kind);

public sealed record McpExerciseMatch(Guid Id, string Name, string Type, IReadOnlyList<string> Muscles, IReadOnlyList<string> MainMuscles);

public sealed record McpExerciseMatches(IReadOnlyList<McpExerciseMatch> Exercises, int Total);

/// <summary>Two workouts or two periods side by side; the one that was asked for is filled.</summary>
public sealed record McpComparison(CompareWorkoutsOutput? Workouts, ComparePeriodsOutput? Periods);

/// <summary>Read-only MCP tools for training (#70). A driving adapter like a controller: it only calls use cases.</summary>
[McpServerToolType]
public sealed class WorkoutTools
{
    private const int MaxResults = 100;

    [McpServerTool(Name = "list_workouts", ReadOnly = true), Description(
        "The user's logged workouts, newest first, in short: exercise names, sets, volume, distance. Everyday activity (a ride to work, a walk) isn't a workout and is left out unless asked for with kind. Use get_workout for the sets of one.")]
    public static Task<ListWorkoutSummariesOutput> List(
        IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> list,
        [Description("First day, yyyy-MM-dd.")] string? from = null,
        [Description("Last day, yyyy-MM-dd.")] string? to = null,
        [Description("Only workouts with this kind of exercise: Strength, Cardio or Plyometric.")] string? type = null,
        [Description("How many at most (1-100).")] int limit = 20,
        [Description(McpArguments.KindsHelp)] string? kind = null,
        CancellationToken ct = default) =>
        list.Execute(new ListWorkoutSummariesInput(
            McpArguments.OptionalDate(from), McpArguments.OptionalDate(to), type, McpArguments.Limit(limit, MaxResults), McpArguments.Kinds(kind)), ct);

    [McpServerTool(Name = "get_workout", ReadOnly = true), Description("One workout with every exercise and set; kind says whether it is a workout or everyday activity.")]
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
                e.Sets.OrderBy(s => s.Order).Select(ToSet).ToList())).ToList(), log.Kind);
    }

    [McpServerTool(Name = "find_workout", ReadOnly = true), Description(
        "Find a workout from a loose description: words from its name or note, an exercise, a weight, a distance, dates. 'The leg day where I first hit 140 on squat' is text 'leg day', exercise 'squat', weightKg 140: " +
        "the first workout with a working set that heavy comes first. Without a match it says so and lists the nearest. An unclear exercise name returns the candidates.")]
    public static Task<FindWorkoutByDescriptionOutput> Find(
        IUseCase<FindWorkoutByDescriptionInput, FindWorkoutByDescriptionOutput> find,
        [Description("Words of the workout's name, note or exercises, for example 'leg day'.")] string? text = null,
        [Description("An exercise it had, for example 'squat'.")] string? exercise = null,
        [Description("A working set at least this heavy (kg), on the exercise when given. Earliest first.")] decimal? weightKg = null,
        [Description("Total distance in km, within a tenth.")] decimal? distanceKm = null,
        [Description("First day, yyyy-MM-dd.")] string? from = null,
        [Description("Last day, yyyy-MM-dd.")] string? to = null,
        [Description("How many at most (1-20).")] int limit = 5,
        [Description(McpArguments.KindsHelp)] string? kind = null,
        CancellationToken ct = default) =>
        find.Execute(new FindWorkoutByDescriptionInput(text, exercise, weightKg, distanceKm,
            McpArguments.OptionalDate(from), McpArguments.OptionalDate(to), McpArguments.Limit(limit, 20), McpArguments.Kinds(kind)), ct);

    [McpServerTool(Name = "compare", ReadOnly = true), Description(
        "Two workouts (firstWorkoutId, secondWorkoutId, from find_workout or list_workouts): per exercise the sets, top set, estimated 1RM and volume side by side, and the change from the first to the second. " +
        "Or two periods (firstFrom, firstTo, secondFrom, secondTo): the period summaries side by side with the change. Give one pair or the other.")]
    public static async Task<McpComparison> Compare(
        IUseCase<CompareWorkoutsInput, CompareWorkoutsOutput> workouts,
        IUseCase<ComparePeriodsInput, ComparePeriodsOutput> periods,
        Guid? firstWorkoutId = null,
        Guid? secondWorkoutId = null,
        [Description("yyyy-MM-dd.")] string? firstFrom = null,
        [Description("yyyy-MM-dd.")] string? firstTo = null,
        [Description("yyyy-MM-dd.")] string? secondFrom = null,
        [Description("yyyy-MM-dd.")] string? secondTo = null,
        CancellationToken ct = default)
    {
        var hasWorkouts = firstWorkoutId is not null || secondWorkoutId is not null;
        var hasPeriods = firstFrom is not null || firstTo is not null || secondFrom is not null || secondTo is not null;
        if (hasWorkouts == hasPeriods)
            throw new McpException("Give two workouts (firstWorkoutId and secondWorkoutId) or two periods (firstFrom, firstTo, secondFrom, secondTo), not both and not neither.");

        if (hasWorkouts)
        {
            if (firstWorkoutId is not { } a || secondWorkoutId is not { } b)
                throw new McpException("Give both firstWorkoutId and secondWorkoutId.");
            return new McpComparison(await workouts.Execute(new CompareWorkoutsInput(a, b), ct), null);
        }

        if (firstFrom is null || firstTo is null || secondFrom is null || secondTo is null)
            throw new McpException("Give all four dates: firstFrom, firstTo, secondFrom and secondTo.");
        var (f1, t1) = McpArguments.Range(firstFrom, firstTo, 7, 366);
        var (f2, t2) = McpArguments.Range(secondFrom, secondTo, 7, 366);
        return new McpComparison(null, await periods.Execute(new ComparePeriodsInput(f1, t1, f2, t2), ct));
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
