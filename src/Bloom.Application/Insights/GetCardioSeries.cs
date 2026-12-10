using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;

namespace Bloom.Application.Insights;

/// <param name="ExerciseId">One activity (running, cycling, ...); null for all cardio together.</param>
/// <param name="From">First day (inclusive); null for everything since the first logged set.</param>
/// <param name="To">Last day (inclusive).</param>
public sealed record GetCardioSeriesInput(Guid? ExerciseId, DateOnly? From, DateOnly To, InsightBucket Bucket);

public sealed record CardioActivitySummary(Guid ExerciseId, string Name, int Sessions, decimal DistanceKm, decimal Minutes);

/// <param name="PaceSecPerKm">Time over distance, for the sessions that have both; null when none do.</param>
public sealed record CardioPoint(DateOnly Start, int Sessions, decimal DistanceKm, decimal Minutes, decimal? PaceSecPerKm);

public sealed record CardioSession(Guid WorkoutId, Guid ExerciseId, DateOnly Date, decimal DistanceKm, decimal Minutes, decimal? PaceSecPerKm);

/// <param name="Activities">Every cardio activity in the period, most sessions first: the picker.</param>
/// <param name="Sessions">The period's sessions (of <see cref="Selected"/>, or all), newest first.</param>
public sealed record GetCardioSeriesOutput(
    DateOnly From, DateOnly To, InsightBucket Bucket, IReadOnlyList<CardioActivitySummary> Activities, Guid? Selected,
    IReadOnlyList<CardioPoint> Points, IReadOnlyList<CardioSession> Sessions);

/// <summary>Cardio distance, time and pace per day, week or month, for one activity or all of them.</summary>
public class GetCardioSeries(ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<GetCardioSeriesInput, GetCardioSeriesOutput>
{
    public async Task<GetCardioSeriesOutput> Execute(GetCardioSeriesInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var sets = await setsQuery.Fetch(userId, null, ct);
        var (from, to) = InsightSeries.Period(input.From, input.To, input.Bucket, sets);

        var all = sets
            .Where(s => s.Type == ExerciseType.Cardio && InsightSeries.IsWorking(s) && InsightSeries.InPeriod(s, from, to))
            .GroupBy(s => (s.WorkoutId, s.ExerciseId))
            .Select(g =>
            {
                var km = g.Sum(InsightSeries.Km);
                var minutes = (decimal)g.Where(s => s.Duration is not null).Sum(s => s.Duration!.Value.TotalMinutes);
                return new CardioSession(g.Key.WorkoutId, g.Key.ExerciseId, InsightSeries.Day(g.First().LoggedAt),
                    decimal.Round(km, 2), decimal.Round(minutes, 1), Pace(km, minutes));
            })
            .ToList();

        var ids = all.Select(s => s.ExerciseId).Distinct().ToList();
        var names = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => e.Name);

        var activities = all.Where(s => names.ContainsKey(s.ExerciseId)).GroupBy(s => s.ExerciseId)
            .Select(g => new CardioActivitySummary(g.Key, names[g.Key], g.Count(), decimal.Round(g.Sum(s => s.DistanceKm), 1), decimal.Round(g.Sum(s => s.Minutes), 0)))
            .OrderByDescending(a => a.Sessions).ThenBy(a => a.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        Guid? selected = input.ExerciseId is { } asked && activities.Any(a => a.ExerciseId == asked) ? asked : null;
        var sessions = all.Where(s => selected is null || s.ExerciseId == selected).ToList();
        var byBucket = sessions.ToLookup(s => InsightSeries.StartOf(s.Date, input.Bucket));

        var points = InsightSeries.Buckets(from, to, input.Bucket).Select(start =>
        {
            var b = byBucket[start].ToList();
            var km = b.Sum(s => s.DistanceKm);
            var paced = b.Where(s => s.PaceSecPerKm is not null).ToList();
            return new CardioPoint(start, b.Count, decimal.Round(km, 1), decimal.Round(b.Sum(s => s.Minutes), 0),
                Pace(paced.Sum(s => s.DistanceKm), paced.Sum(s => s.Minutes)));
        }).ToList();

        return new GetCardioSeriesOutput(from, to, input.Bucket, activities, selected, points,
            sessions.OrderByDescending(s => s.Date).ToList());
    }

    private static decimal? Pace(decimal km, decimal minutes) => km > 0 && minutes > 0 ? decimal.Round(minutes * 60 / km, 0) : null;
}
