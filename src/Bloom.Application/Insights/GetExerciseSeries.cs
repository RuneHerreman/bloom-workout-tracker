using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <summary>What an exercise is counted in: kilos and sets, or distance and time. The two never add up to one total.</summary>
public enum ExerciseMeasure
{
    Strength,
    Cardio,
}

/// <param name="ExerciseId">The exercise to chart; null for a <paramref name="Total"/>, or else the one done most lately.</param>
/// <param name="Total">All strength or all cardio together, instead of one exercise.</param>
/// <param name="From">First day (inclusive); null for everything since the first logged set.</param>
/// <param name="To">Last day (inclusive).</param>
public sealed record GetExerciseSeriesInput(Guid? ExerciseId, ExerciseMeasure? Total, DateOnly? From, DateOnly To, InsightBucket Bucket);

/// <param name="Sessions">Sessions in the period, everyday ones included.</param>
/// <param name="LastDay">The last time it was ever done, also outside the period.</param>
public sealed record ExerciseSeriesItem(Guid ExerciseId, string Name, ExerciseMeasure Measure, int Sessions, DateOnly LastDay);

/// <param name="Sets">Working sets; 0 for cardio.</param>
/// <param name="VolumeKg">Reps × kg over those sets.</param>
/// <param name="PaceSecPerKm">Time over distance, for the sessions that have both; null when none do.</param>
public sealed record ExerciseAmount(int Sessions, int Sets, decimal VolumeKg, decimal DistanceKm, decimal Minutes, decimal? PaceSecPerKm);

/// <param name="All">Training and everyday together: a pace can't be added up afterwards.</param>
public sealed record ExercisePoint(DateOnly Start, ExerciseAmount All, ExerciseAmount Training, ExerciseAmount Everyday);

public sealed record ExerciseSession(
    Guid WorkoutId, Guid ExerciseId, DateOnly Date, WorkoutKind Kind, int Sets, decimal VolumeKg, decimal DistanceKm, decimal Minutes, decimal? PaceSecPerKm);

/// <param name="Exercises">Everything ever logged, what was done most in the last 90 days first: the picker, the same for every period.</param>
/// <param name="Selected">Null for a total, or when nothing was ever logged.</param>
/// <param name="Measure">What the points are counted in; null when nothing was ever logged.</param>
/// <param name="HasEveryday">Whether the period has everyday logs of what is shown. False with Everyday activity off.</param>
/// <param name="Sessions">The period's sessions, newest first.</param>
public sealed record GetExerciseSeriesOutput(
    DateOnly From, DateOnly To, InsightBucket Bucket, IReadOnlyList<ExerciseSeriesItem> Exercises, Guid? Selected, ExerciseMeasure? Measure,
    bool HasEveryday, IReadOnlyList<ExercisePoint> Points, IReadOnlyList<ExerciseSession> Sessions);

/// <summary>
/// How much of one exercise (or of all strength, or all cardio) was done per day, week or month, with training and
/// everyday activity apart (#393). How strong or fast it got is <see cref="GetLiftSeries"/>: that only ever counts training.
/// </summary>
public class GetExerciseSeries(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<GetExerciseSeriesInput, GetExerciseSeriesOutput>
{
    /// <summary>How far back "done most lately" looks.</summary>
    private const int LatelyDays = 90;

    public async Task<GetExerciseSeriesOutput> Execute(GetExerciseSeriesInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var userId = currentUser.UserId.Value;
        var (cardio, everyday) = (user.Value.Preferences.CardioModule, user.Value.Preferences.EverydayActivityModule);

        var training = await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct);
        var around = everyday ? await setsQuery.Fetch(userId, WorkoutKinds.Everyday, null, ct) : [];
        var (from, to) = InsightSeries.Period(input.From, input.To, input.Bucket, [.. training.Concat(around).OrderBy(s => s.Day)]);

        var ever = Sessions(training, WorkoutKind.Workout).Concat(Sessions(around, WorkoutKind.Everyday))
            .Where(s => cardio || s.Measure != ExerciseMeasure.Cardio)
            .ToList();
        var ids = ever.Select(s => s.Row.ExerciseId).Distinct().ToList();
        var names = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => e.Name);

        var all = ever.Where(s => names.ContainsKey(s.Row.ExerciseId)).ToList();
        bool InPeriod(Session s) => s.Row.Date >= from && s.Row.Date <= to;
        bool Lately(Session s) => s.Row.Date <= to && s.Row.Date > to.AddDays(-LatelyDays);
        var exercises = all.GroupBy(s => s.Row.ExerciseId)
            .OrderByDescending(g => g.Count(Lately)).ThenByDescending(g => g.Max(s => s.Row.Date)).ThenBy(g => names[g.Key], StringComparer.OrdinalIgnoreCase)
            .Select(g => new ExerciseSeriesItem(g.Key, names[g.Key], g.First().Measure, g.Count(InPeriod), g.Max(s => s.Row.Date)))
            .ToList();

        var picked = input.Total is null ? exercises.FirstOrDefault(e => e.ExerciseId == input.ExerciseId) ?? exercises.FirstOrDefault() : null;
        var measure = input.Total ?? picked?.Measure;
        var shown = all.Where(s => InPeriod(s) && (picked is null ? s.Measure == measure : s.Row.ExerciseId == picked.ExerciseId)).ToList();
        var byBucket = shown.ToLookup(s => InsightSeries.StartOf(s.Row.Date, input.Bucket));

        var points = InsightSeries.Buckets(from, to, input.Bucket).Select(start =>
        {
            var bucket = byBucket[start].Select(s => s.Row).ToList();
            return new ExercisePoint(start, Amount(bucket),
                Amount([.. bucket.Where(s => s.Kind == WorkoutKind.Workout)]), Amount([.. bucket.Where(s => s.Kind == WorkoutKind.Everyday)]));
        }).ToList();

        return new GetExerciseSeriesOutput(from, to, input.Bucket, exercises, picked?.ExerciseId, measure,
            shown.Any(s => s.Row.Kind == WorkoutKind.Everyday), points, [.. shown.Select(s => s.Row).OrderByDescending(s => s.Date)]);
    }

    private sealed record Session(ExerciseMeasure Measure, ExerciseSession Row);

    /// <summary>One row per exercise per log, warm-ups left out.</summary>
    private static IEnumerable<Session> Sessions(IReadOnlyList<TrainingSetData> sets, WorkoutKind kind) =>
        sets.Where(InsightSeries.IsWorking).GroupBy(s => (s.WorkoutId, s.ExerciseId)).Select(g =>
        {
            var (first, day) = (g.First(), g.First().Day);
            if (first.Type != ExerciseType.Cardio)
                return new Session(ExerciseMeasure.Strength, new ExerciseSession(g.Key.WorkoutId, g.Key.ExerciseId, day, kind,
                    g.Count(), decimal.Round(g.Where(s => s.Reps is > 0).Sum(s => s.Reps!.Value * InsightSeries.Kg(s)), 1), 0, 0, null));
            var km = g.Sum(InsightSeries.Km);
            var minutes = (decimal)g.Sum(s => s.Duration?.TotalMinutes ?? 0);
            return new Session(ExerciseMeasure.Cardio, new ExerciseSession(g.Key.WorkoutId, g.Key.ExerciseId, day, kind,
                0, 0, decimal.Round(km, 2), decimal.Round(minutes, 1), InsightSeries.Pace(km, minutes)));
        });

    private static ExerciseAmount Amount(IReadOnlyList<ExerciseSession> sessions)
    {
        var paced = sessions.Where(s => s.PaceSecPerKm is not null).ToList();
        return new ExerciseAmount(
            sessions.Select(s => s.WorkoutId).Distinct().Count(), sessions.Sum(s => s.Sets), sessions.Sum(s => s.VolumeKg),
            decimal.Round(sessions.Sum(s => s.DistanceKm), 1), decimal.Round(sessions.Sum(s => s.Minutes), 0),
            InsightSeries.Pace(paced.Sum(s => s.DistanceKm), paced.Sum(s => s.Minutes)));
    }
}
