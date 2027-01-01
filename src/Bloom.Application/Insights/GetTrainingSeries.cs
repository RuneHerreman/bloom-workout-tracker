using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace Bloom.Application.Insights;

/// <param name="From">First day (inclusive); null for everything since the first logged set.</param>
/// <param name="To">Last day (inclusive).</param>
public sealed record GetTrainingSeriesInput(DateOnly? From, DateOnly To, InsightBucket Bucket);

/// <param name="Start">First day of the bucket.</param>
/// <param name="ActiveDays">Days with at least one workout.</param>
/// <param name="Sets">Working sets of strength and plyometric exercises (warm-ups and cardio left out).</param>
/// <param name="VolumeKg">Reps × kg over those sets.</param>
/// <param name="AvgRir">The mean reps in reserve of the working sets that have one; a workout without any counts with its rating. Null without either.</param>
/// <param name="Records">Exercises whose heaviest working set beat every earlier one (the first time doesn't count).</param>
public sealed record TrainingPoint(DateOnly Start, int Workouts, int ActiveDays, int Sets, decimal VolumeKg, decimal? AvgRir, int Records);

/// <param name="WeeklyGoal">Workout days per week the user aims for; 0 without a goal.</param>
public sealed record GetTrainingSeriesOutput(DateOnly From, DateOnly To, InsightBucket Bucket, int WeeklyGoal, IReadOnlyList<TrainingPoint> Points);

/// <summary>Workouts, active days, sets, volume, effort and records per day, week or month: the training graphs.</summary>
public class GetTrainingSeries(ICurrentUser currentUser, ITrainingSetsQuery setsQuery, IFindUsersQuery usersQuery)
    : IUseCase<GetTrainingSeriesInput, GetTrainingSeriesOutput>
{
    public async Task<GetTrainingSeriesOutput> Execute(GetTrainingSeriesInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var sets = await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct);
        var goal = (await usersQuery.Fetch(u => u.Id == userId, ct)).FirstOrDefault()?.ActiveDays ?? 0;
        var (from, to) = InsightSeries.Period(input.From, input.To, input.Bucket, sets);

        var recordDays = RecordDays(sets);
        var inPeriod = sets.Where(s => InsightSeries.InPeriod(s, from, to)).ToList();
        var byBucket = inPeriod.ToLookup(s => InsightSeries.StartOf(s.Day, input.Bucket));

        var points = InsightSeries.Buckets(from, to, input.Bucket).Select(start =>
        {
            var bucket = byBucket[start].ToList();
            var working = bucket.Where(s => InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio).ToList();
            var avgRir = InsightSeries.Mean([.. working.GroupBy(s => s.WorkoutId).SelectMany(Rirs)]);
            return new TrainingPoint(
                start,
                bucket.Select(s => s.WorkoutId).Distinct().Count(),
                bucket.Select(s => s.Day).Distinct().Count(),
                working.Count,
                decimal.Round(working.Where(s => s.Reps is > 0).Sum(s => s.Reps!.Value * InsightSeries.Kg(s)), 1),
                avgRir is { } r ? decimal.Round(r, 1) : null,
                recordDays.Count(d => d >= from && d <= to && InsightSeries.StartOf(d, input.Bucket) == start));
        }).ToList();

        return new GetTrainingSeriesOutput(from, to, input.Bucket, goal, points);
    }

    /// <summary>The sets' reps in reserve. In a workout without any, its rating stands in for every set: 10 minus the effort.</summary>
    private static IEnumerable<decimal> Rirs(IEnumerable<TrainingSetData> workout)
    {
        var logged = workout.Where(s => s.Rir is not null).Select(s => (decimal)s.Rir!.Value).ToList();
        return logged.Count > 0 ? logged : workout.Where(s => s.SessionRpe is not null).Select(s => (decimal)(SessionRpe.Max - s.SessionRpe!.Value));
    }

    /// <summary>The day of each weight record, one per exercise per workout.</summary>
    private static List<DateOnly> RecordDays(IReadOnlyList<TrainingSetData> sets)
    {
        var best = new Dictionary<Guid, HeaviestLift>();
        var days = new List<DateOnly>();
        foreach (var workout in sets.Where(s => InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio && s.TotalKg is > 0)
                     .GroupBy(s => (s.WorkoutId, s.ExerciseId)))
        {
            var heaviest = HeaviestLift.Of(workout);
            var exerciseId = workout.Key.ExerciseId;
            var known = best.TryGetValue(exerciseId, out var before);
            if (known && heaviest.Beats(before)) days.Add(workout.First().Day);
            best[exerciseId] = known ? heaviest.And(before) : heaviest;
        }
        return days;
    }
}
