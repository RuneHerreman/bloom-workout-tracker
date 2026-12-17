using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="Exercise">The exercise's name, as a person would say it.</param>
/// <param name="Limit">How many sessions to return, newest first.</param>
public sealed record GetExerciseHistoryInput(string Exercise, int Limit = 20);

public sealed record TopSetData(decimal WeightKg, int? Reps, int? Rir);

/// <param name="Sets">Working sets; warm-ups are left out.</param>
/// <param name="TopSet">The heaviest set (most reps breaks a tie); null when nothing was weighted.</param>
/// <param name="E1rmKg">The session's best estimated 1RM; null without a weighted set with reps.</param>
public sealed record ExerciseSessionData(
    Guid WorkoutId, DateOnly Date, int Sets, TopSetData? TopSet, decimal? E1rmKg,
    int? MaxReps, decimal? DistanceKm, decimal? DurationMinutes);

/// <param name="Exercise">The exercise the name stood for; null when it wasn't clear.</param>
/// <param name="Sessions">Newest first.</param>
/// <param name="TotalSessions">How many sessions there are in all.</param>
/// <param name="Candidates">When the name wasn't clear: the exercises it could mean.</param>
public sealed record GetExerciseHistoryOutput(
    string? Exercise, IReadOnlyList<ExerciseSessionData> Sessions, int TotalSessions, IReadOnlyList<string> Candidates);

/// <summary>One exercise's sessions, found by name, each with its top set and estimated 1RM.</summary>
public class GetExerciseHistory(ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<GetExerciseHistoryInput, GetExerciseHistoryOutput>
{
    private const int MaxCandidates = 10;

    /// <summary>Words people add that the catalog leaves out: a "back squat" or "barbell row" is a "Squat" or "Row".</summary>
    private static readonly string[] ImpliedWords = ["back", "barbell"];

    public async Task<GetExerciseHistoryOutput> Execute(GetExerciseHistoryInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var catalog = await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct);
        var sets = await setsQuery.Fetch(userId, null, ct);
        var logged = sets.Select(s => s.ExerciseId).ToHashSet();

        var (match, candidates) = Find(input.Exercise, catalog, logged);
        if (match is null)
            return new GetExerciseHistoryOutput(null, [], 0, candidates);

        var sessions = sets
            .Where(s => s.ExerciseId == match.Id && s.Marker != SetMarker.WarmUp)
            .GroupBy(s => s.WorkoutId)
            .Select(g => ToSession(g.Key, g.ToList()))
            .OrderByDescending(s => s.Date)
            .ToList();

        return new GetExerciseHistoryOutput(match.Name, sessions.Take(input.Limit).ToList(), sessions.Count, []);
    }

    /// <summary>
    /// The exact name; else the name without an implied word; else the only exercise with all the words. Otherwise the
    /// candidates, the ones you've logged first.
    /// </summary>
    private static (ExerciseData? Match, IReadOnlyList<string> Candidates) Find(
        string name, IReadOnlyList<ExerciseData> catalog, HashSet<Guid> logged)
    {
        var words = Words(name);
        if (words.Length == 0) return (null, []);

        ExerciseData? Named(string[] wanted) => catalog
            .Where(e => Words(e.Name).SequenceEqual(wanted))
            // Your own exercise beats the built-in one with the same name.
            .OrderByDescending(e => logged.Contains(e.Id)).ThenByDescending(e => e.OwnerUserId != null)
            .FirstOrDefault();

        var exact = Named(words) ?? Named(words.Where(w => !ImpliedWords.Contains(w)).ToArray());
        if (exact is not null) return (exact, []);

        var containing = catalog.Where(e => words.All(w => Words(e.Name).Any(n => n.StartsWith(w, StringComparison.Ordinal)))).ToList();
        if (containing.Count == 1) return (containing[0], []);

        // Nothing has all the words: offer what shares one.
        var near = containing.Count > 0
            ? containing
            : catalog.Where(e => Words(e.Name).Intersect(words).Any()).ToList();
        return (null, near
            .OrderByDescending(e => logged.Contains(e.Id)).ThenBy(e => e.Name.Length).ThenBy(e => e.Name, StringComparer.OrdinalIgnoreCase)
            .Take(MaxCandidates)
            .Select(e => e.Name)
            .ToList());
    }

    private static string[] Words(string name) =>
        name.ToLowerInvariant().Split([' ', '-', '(', ')', '/'], StringSplitOptions.RemoveEmptyEntries);

    private static ExerciseSessionData ToSession(Guid workoutId, List<TrainingSetData> sets)
    {
        var top = sets.Where(s => s.TotalKg is > 0).OrderByDescending(s => s.TotalKg).ThenByDescending(s => s.Reps).FirstOrDefault();
        var estimates = sets
            .Where(s => s.TotalKg is > 0 && s.Reps is > 0)
            .Select(s => InsightSeries.E1rm(s.TotalKg!.Value, s.Reps!.Value, s.Rir))
            .ToList();
        var distance = sets.Sum(InsightSeries.Km);
        var minutes = (decimal)sets.Sum(s => s.Duration?.TotalMinutes ?? 0);

        return new ExerciseSessionData(
            workoutId,
            InsightSeries.Day(sets[0].LoggedAt),
            sets.Count,
            top is null ? null : new TopSetData(decimal.Round(top.TotalKg!.Value, 2), top.Reps, top.Rir),
            estimates.Count == 0 ? null : decimal.Round(estimates.Max(), 1),
            sets.Max(s => s.Reps),
            distance > 0 ? decimal.Round(distance, 2) : null,
            minutes > 0 ? decimal.Round(minutes, 1) : null);
    }
}
