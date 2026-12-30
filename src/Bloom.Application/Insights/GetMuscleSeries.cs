using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Insights;

/// <param name="Muscle">A body area (Chest, Back, Legs, ...) to chart; null for the one with the most sets.</param>
/// <param name="From">First day (inclusive); null for everything since the first logged set.</param>
/// <param name="To">Last day (inclusive).</param>
public sealed record GetMuscleSeriesInput(string? Muscle, DateOnly? From, DateOnly To, InsightBucket Bucket);

/// <param name="Sets">Working sets in the period; a set counts 1 for an area a main muscle of its exercise is in, and half for one it only helps in.</param>
/// <param name="SetsPerWeek">Sets spread over the period's weeks.</param>
public sealed record MuscleSummary(string Muscle, decimal Sets, decimal SetsPerWeek);

public sealed record MusclePoint(DateOnly Start, decimal Sets);

/// <param name="Muscles">Every area, most sets first (areas you didn't train included, at 0).</param>
public sealed record GetMuscleSeriesOutput(
    DateOnly From, DateOnly To, InsightBucket Bucket, IReadOnlyList<MuscleSummary> Muscles, string? Selected, IReadOnlyList<MusclePoint> Points);

/// <summary>Working sets per body area per day, week or month, and every area's total for the picker.</summary>
public class GetMuscleSeries(ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<GetMuscleSeriesInput, GetMuscleSeriesOutput>
{
    public async Task<GetMuscleSeriesOutput> Execute(GetMuscleSeriesInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var sets = await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct);
        var (from, to) = InsightSeries.Period(input.From, input.To, input.Bucket, sets);

        var working = sets.Where(s => InsightSeries.InPeriod(s, from, to) && InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio).ToList();
        var ids = working.Select(s => s.ExerciseId).Distinct().ToList();
        var areasOf = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => MuscleRecovery.AreaShares(e.TargetMuscles));

        var perArea = working
            .Where(s => areasOf.ContainsKey(s.ExerciseId))
            .SelectMany(s => areasOf[s.ExerciseId].Select(a => (a.Area, a.Sets, Set: s)))
            .ToList();

        var weeks = Math.Max(1m, (to.DayNumber - from.DayNumber + 1) / 7m);
        var muscles = MuscleTree.Areas.Select(a => a.Area)
            .Concat(perArea.Select(x => x.Area))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(area =>
            {
                var count = perArea.Where(x => x.Area.Equals(area, StringComparison.OrdinalIgnoreCase)).Sum(x => x.Sets);
                return new MuscleSummary(area, count, decimal.Round(count / weeks, 1));
            })
            .OrderByDescending(m => m.Sets).ThenBy(m => m.Muscle, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var selected = input.Muscle is { } asked ? muscles.FirstOrDefault(m => m.Muscle.Equals(asked, StringComparison.OrdinalIgnoreCase))?.Muscle : null;
        selected ??= muscles.FirstOrDefault(m => m.Sets > 0)?.Muscle;

        var byBucket = perArea
            .Where(x => x.Area.Equals(selected, StringComparison.OrdinalIgnoreCase))
            .ToLookup(x => InsightSeries.StartOf(x.Set.Day, input.Bucket));
        var points = selected is null
            ? []
            : InsightSeries.Buckets(from, to, input.Bucket).Select(start => new MusclePoint(start, byBucket[start].Sum(x => x.Sets))).ToList();

        return new GetMuscleSeriesOutput(from, to, input.Bucket, muscles, selected, points);
    }
}
