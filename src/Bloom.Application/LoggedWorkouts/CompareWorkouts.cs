using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record CompareWorkoutsInput(Guid First, Guid Second);

/// <param name="Sets">Working sets; warm-ups are left out.</param>
/// <param name="E1rmKg">The best estimated 1RM; null without a weighted set with reps.</param>
/// <param name="VolumeKg">Reps x weight over the working sets.</param>
public sealed record ExerciseFigures(int Sets, TopSetData? TopSet, decimal? E1rmKg, decimal VolumeKg);

/// <param name="First">Null when the exercise isn't in that workout.</param>
public sealed record ExerciseComparison(string Name, ExerciseFigures? First, ExerciseFigures? Second, decimal? E1rmChangeKg, decimal VolumeChangeKg);

public sealed record ComparedWorkout(Guid Id, DateTime LoggedAt, string Name, int Sets, decimal VolumeKg);

public sealed record CompareWorkoutsOutput(ComparedWorkout First, ComparedWorkout Second, IReadOnlyList<ExerciseComparison> Exercises);

/// <summary>Two workouts side by side: per exercise the sets, top set, estimated 1RM and volume, and what changed from the first to the second.</summary>
public class CompareWorkouts(ICurrentUser currentUser, IFindLoggedWorkoutsQuery logsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<CompareWorkoutsInput, CompareWorkoutsOutput>
{
    public async Task<CompareWorkoutsOutput> Execute(CompareWorkoutsInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var logs = await logsQuery.Fetch(WorkoutKinds.All, l => l.UserId == userId && (l.Id == input.First || l.Id == input.Second), ct);
        var first = logs.FirstOrDefault(l => l.Id == input.First) ?? throw new LoggedWorkoutNotFoundException($"Workout not found | Id: {input.First}");
        var second = logs.FirstOrDefault(l => l.Id == input.Second) ?? throw new LoggedWorkoutNotFoundException($"Workout not found | Id: {input.Second}");
        var names = (await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct)).ToDictionary(e => e.Id, e => e.Name);

        var a = Figures(first);
        var b = Figures(second);
        var order = first.LoggedExercises.OrderBy(e => e.Order).Select(e => e.ExerciseId)
            .Concat(second.LoggedExercises.OrderBy(e => e.Order).Select(e => e.ExerciseId)).Distinct();

        var exercises = order.Select(id =>
        {
            var left = a.GetValueOrDefault(id);
            var right = b.GetValueOrDefault(id);
            return new ExerciseComparison(names.GetValueOrDefault(id, "Unknown exercise"), left, right,
                left?.E1rmKg is { } x && right?.E1rmKg is { } y ? decimal.Round(y - x, 1) : null,
                (right?.VolumeKg ?? 0) - (left?.VolumeKg ?? 0));
        }).ToList();

        return new CompareWorkoutsOutput(Brief(first, a), Brief(second, b), exercises);
    }

    private static ComparedWorkout Brief(LoggedWorkoutData log, Dictionary<Guid, ExerciseFigures> figures) =>
        new(log.Id, log.LoggedAt, log.Name, figures.Values.Sum(f => f.Sets), figures.Values.Sum(f => f.VolumeKg));

    private static Dictionary<Guid, ExerciseFigures> Figures(LoggedWorkoutData log) =>
        log.LoggedExercises.GroupBy(e => e.ExerciseId).ToDictionary(g => g.Key, g =>
        {
            var sets = g.SelectMany(e => e.Sets).Where(s => s.Marker != SetMarker.WarmUp).ToList();
            var top = sets.Where(s => s.TotalKg is > 0).OrderByDescending(s => s.TotalKg).ThenByDescending(s => s.Reps).FirstOrDefault();
            var estimates = sets.Where(s => s.TotalKg is > 0 && s.Reps is > 0).Select(s => InsightSeries.E1rm(s.TotalKg!.Value, s.Reps!.Value, s.Rir)).ToList();
            return new ExerciseFigures(sets.Count,
                top is null ? null : new TopSetData(decimal.Round(top.TotalKg!.Value, 2), top.Reps, top.Rir),
                estimates.Count == 0 ? null : decimal.Round(estimates.Max(), 1),
                decimal.Round(sets.Where(s => s.Type != Bloom.Domain.Exercises.Enums.ExerciseType.Cardio).Sum(s => (s.Reps ?? 0) * (s.TotalKg ?? 0)), 1));
        });
}
