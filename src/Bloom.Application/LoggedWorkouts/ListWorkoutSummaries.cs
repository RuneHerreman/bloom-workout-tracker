using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Shared.Exceptions;
using ExerciseType = Bloom.Domain.Exercises.Enums.ExerciseType;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="Type">Only workouts with a set of this exercise type (Strength, Cardio or Plyometric).</param>
/// <param name="Limit">How many to return, newest first.</param>
/// <param name="Kinds">Everyday logs are left out unless asked for.</param>
public sealed record ListWorkoutSummariesInput(DateOnly? From, DateOnly? To, string? Type, int Limit = 20, WorkoutKinds Kinds = WorkoutKinds.Workout);

/// <param name="Sets">Working sets; warm-ups are left out.</param>
/// <param name="VolumeKg">Reps x weight over the working sets.</param>
public sealed record WorkoutSummaryData(
    Guid Id, DateTime LoggedAt, string Name, IReadOnlyList<string> Exercises, int Sets, decimal VolumeKg,
    decimal? DistanceKm, decimal? DurationMinutes, int? SessionRpe, WorkoutKind Kind = WorkoutKind.Workout);

/// <param name="Total">How many workouts matched, also those past the limit.</param>
public sealed record ListWorkoutSummariesOutput(IReadOnlyList<WorkoutSummaryData> Workouts, int Total);

/// <summary>Your workouts in short: what was in each and how much, without the sets.</summary>
public class ListWorkoutSummaries(ICurrentUser currentUser, IFindLoggedWorkoutsQuery logsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput>
{
    private const decimal MilesToKm = 1.609344m;

    public async Task<ListWorkoutSummariesOutput> Execute(ListWorkoutSummariesInput input, CancellationToken ct = default)
    {
        if (input.To < input.From)
            throw new BloomGeneralException("'to' must be on or after 'from'.");
        ExerciseType? type = null;
        if (!string.IsNullOrWhiteSpace(input.Type))
            type = Enum.TryParse<ExerciseType>(input.Type, ignoreCase: true, out var parsed) && Enum.IsDefined(parsed)
                ? parsed
                : throw new BloomGeneralException($"'type' must be one of: {string.Join(", ", Enum.GetNames<ExerciseType>())}.");

        var userId = currentUser.UserId.Value;
        var logs = await logsQuery.Fetch(input.Kinds, LoggedWorkoutDataFilters.ByProperty(
            userId,
            from: input.From?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
            to: input.To?.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc)), ct);

        var matching = logs
            .Where(l => type is null || l.LoggedExercises.Any(e => e.Sets.Any(s => s.Type == type)))
            .OrderByDescending(l => l.LoggedAt)
            .ToList();
        var names = (await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct))
            .ToDictionary(e => e.Id, e => e.Name);

        return new ListWorkoutSummariesOutput(matching.Take(input.Limit).Select(l => Summarise(l, names)).ToList(), matching.Count);
    }

    private static WorkoutSummaryData Summarise(LoggedWorkoutData log, Dictionary<Guid, string> names)
    {
        var sets = log.LoggedExercises.SelectMany(e => e.Sets).Where(s => s.Marker != SetMarker.WarmUp).ToList();
        var distance = sets.Sum(s => s.Distance is not { } d ? 0 : d.Unit == DistanceUnit.Miles ? d.Value * MilesToKm : d.Value);
        var minutes = (decimal)sets.Sum(s => s.Duration?.TotalMinutes ?? 0);

        return new WorkoutSummaryData(
            log.Id,
            log.LoggedAt,
            log.Name,
            log.LoggedExercises.OrderBy(e => e.Order).Select(e => names.GetValueOrDefault(e.ExerciseId, "Unknown exercise")).ToList(),
            sets.Count,
            decimal.Round(sets.Where(s => s.Type != ExerciseType.Cardio).Sum(s => (s.Reps ?? 0) * (s.TotalKg ?? 0)), 1),
            distance > 0 ? decimal.Round(distance, 2) : null,
            minutes > 0 ? decimal.Round(minutes, 1) : null,
            log.SessionRpe,
            log.Kind);
    }
}
