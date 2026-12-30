using System.Globalization;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="Text">Words of the workout's name, note or exercise names ("leg day"); each has to be there.</param>
/// <param name="Exercise">An exercise it contained, by the name a person would say.</param>
/// <param name="WeightKg">With <paramref name="Exercise"/> (else any exercise): a working set at least this heavy. The first time wins.</param>
/// <param name="DistanceKm">Total distance within a tenth of this.</param>
/// <param name="Kinds">Everyday logs are left out unless asked for.</param>
public sealed record FindWorkoutByDescriptionInput(
    string? Text = null, string? Exercise = null, decimal? WeightKg = null, decimal? DistanceKm = null,
    DateOnly? From = null, DateOnly? To = null, int Limit = 5, WorkoutKinds Kinds = WorkoutKinds.Workout);

public sealed record FoundWorkout(Guid Id, DateTime LoggedAt, string Name, IReadOnlyList<string> Exercises, IReadOnlyList<string> Why, WorkoutKind Kind = WorkoutKind.Workout);

/// <param name="Matches">Workouts that fit everything said. With a weight, the earliest first; else the newest.</param>
/// <param name="Nearest">Only when nothing matched: what fits most of it.</param>
/// <param name="Candidates">When the exercise name wasn't clear: what it could mean.</param>
public sealed record FindWorkoutByDescriptionOutput(
    IReadOnlyList<FoundWorkout> Matches, IReadOnlyList<FoundWorkout> Nearest, IReadOnlyList<string> Candidates, string Message);

/// <summary>Finds a workout from a loose description: words, an exercise, a weight or a distance, in a stretch of dates.</summary>
public class FindWorkoutByDescription(ICurrentUser currentUser, IFindLoggedWorkoutsQuery logsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<FindWorkoutByDescriptionInput, FindWorkoutByDescriptionOutput>
{
    private const decimal MilesToKm = 1.609344m;
    private const decimal DistanceMargin = 0.1m;

    public async Task<FindWorkoutByDescriptionOutput> Execute(FindWorkoutByDescriptionInput input, CancellationToken ct = default)
    {
        var words = (input.Text ?? "").ToLowerInvariant().Split([' ', ',', '-'], StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0 && string.IsNullOrWhiteSpace(input.Exercise) && input.WeightKg is null && input.DistanceKm is null)
            throw new BloomGeneralException("Say what to look for: words, an exercise, a weight or a distance.");
        if (input.To < input.From)
            throw new BloomGeneralException("'to' must be on or after 'from'.");

        var userId = currentUser.UserId.Value;
        var catalog = await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct);
        var logs = await logsQuery.Fetch(input.Kinds, LoggedWorkoutDataFilters.ByProperty(
            userId,
            from: input.From?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
            to: input.To?.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc)), ct);

        LoggedExerciseMatch? wanted = null;
        if (!string.IsNullOrWhiteSpace(input.Exercise))
        {
            var logged = logs.SelectMany(l => l.LoggedExercises).Select(e => e.ExerciseId).ToHashSet();
            var (match, candidates) = ExerciseNames.Find(input.Exercise, catalog, logged);
            if (match is null)
                return new FindWorkoutByDescriptionOutput([], [], candidates,
                    candidates.Count == 0 ? $"No exercise is called “{input.Exercise}”." : $"“{input.Exercise}” could be more than one exercise. Nothing was searched.");
            wanted = new LoggedExerciseMatch(match.Id, match.Name);
        }

        var names = catalog.ToDictionary(e => e.Id, e => e.Name);
        var scored = logs.Select(l => Score(l, input, words, wanted, names)).ToList();
        var limit = Math.Clamp(input.Limit, 1, 20);

        var matches = scored.Where(s => s.All).ToList();
        if (matches.Count > 0)
        {
            var ordered = input.WeightKg is not null ? matches.OrderBy(s => s.Log.LoggedAt) : matches.OrderByDescending(s => s.Log.LoggedAt);
            return new FindWorkoutByDescriptionOutput(ordered.Take(limit).Select(s => s.ToFound(names)).ToList(), [], [],
                matches.Count > limit ? $"{matches.Count} workouts fit; these are the first {limit}." : $"{matches.Count} workouts fit.");
        }

        var nearest = scored.Where(s => s.Points > 0).OrderByDescending(s => s.Points).ThenByDescending(s => s.Log.LoggedAt).Take(limit).ToList();
        return new FindWorkoutByDescriptionOutput([], nearest.Select(s => s.ToFound(names)).ToList(), [],
            nearest.Count == 0 ? "Nothing matches, and nothing comes close." : "Nothing matches all of it. These come closest.");
    }

    private sealed record LoggedExerciseMatch(Guid Id, string Name);

    private sealed record Scored(LoggedWorkoutData Log, decimal Points, bool All, List<string> Why)
    {
        public FoundWorkout ToFound(Dictionary<Guid, string> names) => new(Log.Id, Log.LoggedAt, Log.Name,
            Log.LoggedExercises.OrderBy(e => e.Order).Select(e => names.GetValueOrDefault(e.ExerciseId, "Unknown exercise")).ToList(), Why, Log.Kind);
    }

    private static Scored Score(LoggedWorkoutData log, FindWorkoutByDescriptionInput input, string[] words, LoggedExerciseMatch? wanted, Dictionary<Guid, string> names)
    {
        decimal points = 0;
        var all = true;
        var why = new List<string>();

        if (words.Length > 0)
        {
            var haystack = string.Join(' ', [log.Name, log.Note ?? "", .. log.LoggedExercises.Select(e => names.GetValueOrDefault(e.ExerciseId, ""))]).ToLowerInvariant();
            var found = words.Count(w => haystack.Contains(w, StringComparison.Ordinal));
            points += (decimal)found / words.Length;
            if (found == words.Length) why.Add($"has “{string.Join(' ', words)}”"); else all = false;
        }

        var exercises = wanted is null ? log.LoggedExercises : log.LoggedExercises.Where(e => e.ExerciseId == wanted.Id).ToList();
        if (wanted is not null)
        {
            if (exercises.Count > 0) { points++; why.Add($"has {wanted.Name}"); } else all = false;
        }

        var working = exercises.SelectMany(e => e.Sets).Where(s => s.Marker != SetMarker.WarmUp).ToList();
        if (input.WeightKg is { } target)
        {
            var best = working.Where(s => s.TotalKg is > 0).Select(s => s.TotalKg!.Value).DefaultIfEmpty(0).Max();
            points += Math.Min(1, best / target);
            if (best >= target) why.Add(string.Create(CultureInfo.InvariantCulture, $"{(wanted?.Name ?? "a lift")} {best:0.##} kg")); else all = false;
        }

        if (input.DistanceKm is { } km)
        {
            var total = working.Sum(s => s.Distance is not { } d ? 0 : d.Unit == DistanceUnit.Miles ? d.Value * MilesToKm : d.Value);
            var off = km == 0 ? 1 : Math.Abs(total - km) / km;
            points += Math.Max(0, 1 - off);
            if (off <= DistanceMargin) why.Add(string.Create(CultureInfo.InvariantCulture, $"{total:0.##} km")); else all = false;
        }

        return new Scored(log, points, all, why);
    }
}
