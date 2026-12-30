using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;
using ExerciseType = Bloom.Domain.Exercises.Enums.ExerciseType;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="Weight">In <paramref name="WeightUnit"/> (kg when left out); on a bodyweight exercise what was added, or below 0 assisted.</param>
public sealed record NamedSetRequest(
    int? Reps = null, decimal? Weight = null, string? WeightUnit = null, int? Rir = null, string? Marker = null,
    decimal? Distance = null, string? DistanceUnit = null, int? DurationSeconds = null);

/// <param name="LoadStyle">Templates only: TopSetBackOff or SameRir for its suggested weights; null = the user's default.</param>
/// <param name="BackOffPercent">Templates only: how much lighter the back-off sets are (0-40); null = the user's default.</param>
public sealed record NamedExerciseRequest(string Exercise, IReadOnlyList<NamedSetRequest> Sets, string? Note = null,
    string? LoadStyle = null, int? BackOffPercent = null);

public sealed record LogWorkoutByNameInput(
    IReadOnlyList<NamedExerciseRequest> Exercises, string? Name = null, string? Note = null,
    DateTime? LoggedAt = null, int? SessionRpe = null, WorkoutKind Kind = WorkoutKind.Workout);

/// <param name="Candidates">What it could be, to ask again with the full name; empty when nothing is close.</param>
public sealed record UnclearExerciseData(string Exercise, IReadOnlyList<string> Candidates);

/// <param name="WorkoutId">Null when a name was unclear, and then nothing was logged.</param>
/// <param name="Logged">The exercises as Bloom calls them.</param>
public sealed record LogWorkoutByNameOutput(
    Guid? WorkoutId, IReadOnlyList<string> Logged, IReadOnlyList<UnclearExerciseData> Unclear);

/// <summary>Logs a workout from exercise names (#71). Every name is resolved first; one unclear name logs nothing.</summary>
public class LogWorkoutByName(
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery exerciseQuery,
    ITrainingSetsQuery setsQuery,
    IUseCase<CreateLoggedWorkoutInput, CreateLoggedWorkoutOutput> create
) : IUseCase<LogWorkoutByNameInput, LogWorkoutByNameOutput>
{
    public const int MaxExercises = 30;
    public const int MaxSets = 50;
    private const int MaxNameLength = 200;
    private const int MaxNoteLength = 2000;

    public async Task<LogWorkoutByNameOutput> Execute(LogWorkoutByNameInput input, CancellationToken ct = default)
    {
        Check(input);

        var userId = currentUser.UserId.Value;
        var catalog = await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct);
        var logged = (await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct)).Select(s => s.ExerciseId).ToHashSet();

        var found = new List<(NamedExerciseRequest Asked, ExerciseData Exercise)>();
        var unclear = new List<UnclearExerciseData>();
        foreach (var asked in input.Exercises)
        {
            var (match, candidates) = ExerciseNames.Find(asked.Exercise, catalog, logged);
            if (match is null) unclear.Add(new UnclearExerciseData(asked.Exercise, candidates));
            else found.Add((asked, match));
        }
        if (unclear.Count > 0) return new LogWorkoutByNameOutput(null, [], unclear);

        var exercises = found.Select((f, order) => new LoggedExerciseInput(
            f.Exercise.Id,
            order,
            f.Asked.Sets.Select((s, i) => ToSet(f.Exercise, s, i)).ToList(),
            Note: f.Asked.Note)).ToList();

        var created = await create.Execute(new CreateLoggedWorkoutInput(
            string.IsNullOrWhiteSpace(input.Name) ? "Workout" : input.Name.Trim(),
            exercises,
            input.Note,
            input.LoggedAt,
            SessionRpe: input.SessionRpe,
            Kind: input.Kind), ct);

        return new LogWorkoutByNameOutput(created.LoggedWorkoutId, found.Select(f => f.Exercise.Name).ToList(), []);
    }

    /// <summary>The limits the HTTP request has, with a reason the assistant can act on.</summary>
    internal static void Check(LogWorkoutByNameInput input)
    {
        Ensure(input.Exercises is { Count: > 0 and <= MaxExercises }, $"Give 1 to {MaxExercises} exercises.");
        Ensure(input.Name is null || input.Name.Trim().Length <= MaxNameLength, $"A name is at most {MaxNameLength} characters.");
        Ensure(input.Note is null || input.Note.Length <= MaxNoteLength, $"A note is at most {MaxNoteLength} characters.");
        Ensure(input.SessionRpe is null or (>= 0 and <= 10), "Session RPE is 0 to 10.");
        foreach (var exercise in input.Exercises)
        {
            Ensure(!string.IsNullOrWhiteSpace(exercise.Exercise), "Every exercise needs a name.");
            Ensure(exercise.Sets is { Count: > 0 and <= MaxSets }, $"Give 1 to {MaxSets} sets per exercise.");
            Ensure(exercise.Note is null || exercise.Note.Length <= MaxNoteLength, $"A note is at most {MaxNoteLength} characters.");
            foreach (var set in exercise.Sets)
            {
                Ensure(set.Reps is null or (> 0 and <= 10000), "Reps are 1 or more.");
                Ensure(set.Weight is null or (>= -1000 and <= 10000), "Weight is between -1000 and 10000.");
                Ensure(set.Rir is null or (>= 0 and <= 10), "RIR is 0 to 10.");
                Ensure(set.Distance is null or (> 0 and <= 10000), "Distance is more than 0.");
                Ensure(set.DurationSeconds is null or (> 0 and <= 172800), "A duration is more than 0 and at most two days.");
                Ensure(OneOf(set.WeightUnit, "Kg", "Lbs"), "The weight unit is Kg or Lbs.");
                Ensure(OneOf(set.DistanceUnit, "Km", "Miles"), "The distance unit is Km or Miles.");
                Ensure(OneOf(set.Marker, "W", "WarmUp", "D", "DropSet", "F", "Failure"), "A marker is WarmUp, DropSet or Failure.");
            }
        }
    }

    internal static LoggedSetInput ToSet(ExerciseData exercise, NamedSetRequest set, int order)
    {
        var type = Enum.Parse<ExerciseType>(exercise.Type, ignoreCase: true);
        Ensure(type == ExerciseType.Cardio || set.Reps is not null, $"Say how many reps for {exercise.Name}.");

        return new LoggedSetInput(
            exercise.Type, order,
            set.DurationSeconds is { } seconds ? TimeSpan.FromSeconds(seconds) : null,
            set.Distance, set.DistanceUnit, set.Reps, set.Weight, set.WeightUnit, set.Rir, set.Marker);
    }

    private static bool OneOf(string? value, params string[] allowed) =>
        string.IsNullOrEmpty(value) || allowed.Contains(value, StringComparer.OrdinalIgnoreCase);

    private static void Ensure(bool ok, string otherwise)
    {
        if (!ok) throw new BloomGeneralException(otherwise);
    }
}
