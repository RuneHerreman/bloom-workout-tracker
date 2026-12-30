using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using ExerciseType = Bloom.Domain.Exercises.Enums.ExerciseType;

namespace Bloom.Application.Reviews;

/// <param name="From">First day of the period (inclusive, UTC).</param>
/// <param name="To">Last day of the period (inclusive, UTC).</param>
public sealed record GetPeriodSummaryInput(DateOnly From, DateOnly To);

/// <param name="MuscleGroup">A body area from <see cref="MuscleTree"/> (Chest, Back, Legs, ...).</param>
/// <param name="Sets">Working sets: 1 when a main muscle of the exercise is in the area, half when it only helps.</param>
public sealed record MuscleGroupSets(string MuscleGroup, decimal Sets);

/// <param name="Sessions">Workouts with at least one cardio set.</param>
public sealed record CardioSummary(decimal Sessions, decimal DistanceKm, decimal DurationMinutes);

/// <param name="AvgSleepMinutes">Average time asleep per night (naps count towards their wake date).</param>
/// <param name="WeightKg">Last weigh-in in the period.</param>
/// <param name="WeightChangeKg">Last weigh-in in the period minus the one before the period (or the first in the period).</param>
/// <param name="WeightChangeClear">Whether that change is bigger than the person's day-to-day noise (#327): true clear, false within it, null when there is no tag (Insights off or too few weigh-ins).</param>
public sealed record HealthSummary(
    decimal? AvgSleepMinutes,
    decimal? AvgRestingHr,
    decimal? AvgSteps,
    decimal? WeightKg,
    decimal? WeightChangeKg,
    bool? WeightChangeClear = null
);

/// <summary>
/// The numbers of one period. For the "4-period average" the same shape holds averages, which is why counts are decimals.
/// </summary>
/// <param name="Sets">Working sets (warm-ups and cardio excluded).</param>
/// <param name="VolumeKg">Sum of reps x weight (kg) over working sets.</param>
public sealed record PeriodMetrics(
    decimal Sessions,
    decimal ActiveDays,
    decimal Sets,
    decimal VolumeKg,
    IReadOnlyList<MuscleGroupSets> SetsByMuscleGroup,
    CardioSummary Cardio,
    HealthSummary Health
);

/// <summary>An exercise whose best working weight in the period beat everything logged before it.</summary>
/// <param name="ClearChange">Whether the gain in estimated 1RM is bigger than the lift's day-to-day noise (#327): null when there is no tag.</param>
public sealed record PeriodPr(Guid ExerciseId, string ExerciseName, decimal WeightKg, decimal PreviousBestKg, DateOnly Date, bool? ClearChange = null);

/// <param name="WeeklyActiveDays">The user's goal: workout days per week.</param>
/// <param name="PeriodTarget">The goal scaled to the period's length (at least 1).</param>
public sealed record GoalProgress(int WeeklyActiveDays, int PeriodTarget, int ActiveDays, bool Reached);

/// <param name="Days">Length of the period; <see cref="Previous"/> and the periods behind <see cref="Average"/> have the same length.</param>
/// <param name="Previous">The period of equal length right before this one.</param>
/// <param name="Average">The mean of the four periods before this one, counting only periods since the first logged workout.</param>
/// <param name="AveragePeriods">How many of those four periods the average is based on (0: no history yet).</param>
/// <param name="Goal">Null when the user has no goal.</param>
public sealed record GetPeriodSummaryOutput(
    DateOnly From,
    DateOnly To,
    int Days,
    PeriodMetrics Current,
    PeriodMetrics Previous,
    PeriodMetrics Average,
    int AveragePeriods,
    IReadOnlyList<PeriodPr> Prs,
    GoalProgress? Goal
);

/// <summary>
/// A review of any period (a week, a month, a year): sessions, volume, sets per muscle group, cardio, PRs, goal progress and
/// health averages, set against the previous period and the average of the four before it. Weekly review, monthly and
/// yearly recaps all read this. Periods are whole days on the person's own clock.
/// </summary>
public class GetPeriodSummary(
    ICurrentUser currentUser,
    ITrainingHistoryQuery trainingQuery,
    IUnitOfWork uow
) : IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput>
{
    public const int MaxDays = 366;
    private const int AverageOver = 4;
    private const decimal MilesToKm = 1.609344m;

    public Task<GetPeriodSummaryOutput> Execute(GetPeriodSummaryInput input, CancellationToken ct = default) =>
        Summarize(trainingQuery, uow, currentUser.UserId, input, ct);

    /// <summary>The same summary for a given user, for work without a signed-in one (the recap emails).</summary>
    internal static async Task<GetPeriodSummaryOutput> Summarize(
        ITrainingHistoryQuery trainingQuery, IUnitOfWork uow, UserId userId, GetPeriodSummaryInput input, CancellationToken ct)
    {
        if (input.To < input.From)
            throw new BloomGeneralException("'to' must be on or after 'from'.");
        var days = input.To.DayNumber - input.From.DayNumber + 1;
        if (days > MaxDays)
            throw new BloomGeneralException($"A period can span at most {MaxDays} days.");

        var earliest = input.From.AddDays(-AverageOver * days);

        var user = await uow.Repo<IUserRepository>().ById(userId);
        var zone = user.HasValue ? LocalDays.ZoneOf(user.Value) : TimeZoneInfo.Utc;
        // Insights off: nothing about noise is worked out.
        var noise = user.HasValue && user.Value.Preferences is { TrainingScienceModule: true, Insights: true };
        var history = await trainingQuery.Fetch(userId.Value, WorkoutKinds.Workout, ToUtc(input.To.AddDays(1), zone), ct);
        var exercises = history.Exercises.ToDictionary(e => e.Id);

        var activity = HealthSourcePriority.PreferredPerDay(await uow.Repo<IDailyActivityRepository>().ForUser(userId, earliest, input.To, ct));
        var heart = HealthSourcePriority.PreferredPerDay(await uow.Repo<IHeartMetricsRepository>().ForUser(userId, earliest, input.To, ct));
        var sleepNights = HealthSourcePriority.PreferredSleepPerDay(await uow.Repo<ISleepSessionRepository>().ForUser(userId, earliest, input.To, ct))
            .GroupBy(s => s.Date)
            .ToDictionary(g => g.Key, g => g.Sum(s => s.AsleepMin));
        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(userId, null, input.To, ct);

        PeriodMetrics Metrics(int back)
        {
            var from = input.From.AddDays(-back * days);
            var to = input.To.AddDays(-back * days);
            var workouts = history.Workouts.Where(w => InRange(w.LoggedAt, from, to, zone)).ToList();
            return BuildMetrics(workouts, exercises, zone, from, to, activity, heart, sleepNights, weighIns, noise);
        }

        var current = Metrics(0);
        var previous = Metrics(1);

        var firstWorkout = history.Workouts.Count == 0 ? (DateOnly?)null : LocalDays.Of(history.Workouts.Min(w => w.LoggedAt), zone);
        var averaged = Enumerable.Range(1, AverageOver)
            .Where(back => firstWorkout is { } first && input.To.AddDays(-back * days) >= first)
            .Select(Metrics)
            .ToList();

        var from0 = ToUtc(input.From, zone);
        var inPeriod = history.Workouts.Where(w => InRange(w.LoggedAt, input.From, input.To, zone)).ToList();
        var before = history.Workouts.Where(w => w.LoggedAt < from0).ToList();

        return new GetPeriodSummaryOutput(
            input.From, input.To, days,
            current, previous, Average(averaged), averaged.Count,
            FindPrs(inPeriod, before, exercises, zone, noise ? history.Workouts : null, input.From, input.To),
            BuildGoal(history.WeeklyActiveDaysGoal, days, (int)current.ActiveDays));
    }

    private static PeriodMetrics BuildMetrics(
        List<LoggedWorkoutData> workouts,
        Dictionary<Guid, ExerciseData> exercises,
        TimeZoneInfo zone,
        DateOnly from,
        DateOnly to,
        IReadOnlyList<DailyActivity> activity,
        IReadOnlyList<HeartMetrics> heart,
        Dictionary<DateOnly, int> sleepNights,
        IReadOnlyList<BodyMeasurement> weighIns,
        bool noise)
    {
        var workingSets = workouts
            .SelectMany(w => w.LoggedExercises)
            .SelectMany(e => e.Sets.Select(s => (Exercise: e, Set: s)))
            .Where(x => x.Set.Marker != SetMarker.WarmUp)
            .ToList();
        var strengthSets = workingSets.Where(x => x.Set.Type != ExerciseType.Cardio).ToList();

        var volume = strengthSets
            .Where(x => x.Set.Reps is > 0 && x.Set.Weight is not null)
            .Sum(x => x.Set.Reps!.Value * x.Set.TotalKg!.Value);

        var bySetsByGroup = strengthSets
            .Where(x => exercises.ContainsKey(x.Exercise.ExerciseId))
            .SelectMany(x => MuscleRecovery.AreaShares(exercises[x.Exercise.ExerciseId].TargetMuscles))
            .GroupBy(a => a.Area, StringComparer.OrdinalIgnoreCase)
            .Select(g => new MuscleGroupSets(g.Key, g.Sum(a => a.Sets)))
            .OrderByDescending(g => g.Sets).ThenBy(g => g.MuscleGroup, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var cardioSets = workouts.SelectMany(w => w.LoggedExercises).SelectMany(e => e.Sets).Where(s => s.Type == ExerciseType.Cardio).ToList();
        var cardio = new CardioSummary(
            workouts.Count(w => w.LoggedExercises.Any(e => e.Sets.Any(s => s.Type == ExerciseType.Cardio))),
            decimal.Round(cardioSets.Where(s => s.Distance is not null).Sum(s => ToKm(s.Distance!)), 1),
            decimal.Round((decimal)cardioSets.Where(s => s.Duration is not null).Sum(s => s.Duration!.Value.TotalMinutes), 0));

        var nights = sleepNights.Where(kv => kv.Key >= from && kv.Key <= to).Select(kv => (decimal)kv.Value).ToList();
        var restingHr = heart.Where(h => h.Date >= from && h.Date <= to && h.RestingHr is not null).Select(h => (decimal)h.RestingHr!.Value).ToList();
        var steps = activity.Where(a => a.Date >= from && a.Date <= to && a.Steps is not null).Select(a => (decimal)a.Steps!.Value).ToList();

        var inPeriod = weighIns.Where(b => b.Date >= from && b.Date <= to).OrderBy(b => b.Date).ToList();
        decimal? weight = inPeriod.Count == 0 ? null : inPeriod[^1].WeightKg;
        decimal? change = null;
        bool? changeClear = null;
        if (inPeriod.Count > 0)
        {
            var baseline = weighIns.LastOrDefault(b => b.Date < from) ?? inPeriod[0];
            if (baseline != inPeriod[^1])
            {
                change = decimal.Round(inPeriod[^1].WeightKg - baseline.WeightKg, 2);
                if (noise)
                    changeClear = ToTag(NoiseFloor.Judge((double)change.Value, weighIns.Where(b => b.Date < from).Select(b => new NoiseReading(b.Date, (double)b.WeightKg)), from.AddDays(-1)));
            }
        }

        return new PeriodMetrics(
            workouts.Count,
            workouts.Select(w => LocalDays.Of(w.LoggedAt, zone)).Distinct().Count(),
            strengthSets.Count,
            decimal.Round(volume, 1),
            bySetsByGroup,
            cardio,
            new HealthSummary(MeanOrNull(nights), MeanOrNull(restingHr), MeanOrNull(steps), weight, change, changeClear));
    }

    private static IReadOnlyList<PeriodPr> FindPrs(
        List<LoggedWorkoutData> inPeriod, List<LoggedWorkoutData> before, Dictionary<Guid, ExerciseData> exercises, TimeZoneInfo zone,
        IReadOnlyList<LoggedWorkoutData>? noiseHistory, DateOnly from, DateOnly to)
    {
        var sessions = noiseHistory is null ? null : E1rmSessions(noiseHistory, zone);
        var bestBefore = BestKgPerExercise(before);

        return inPeriod
            .OrderBy(w => w.LoggedAt)
            .SelectMany(w => w.LoggedExercises.SelectMany(e => e.Sets
                .Where(s => s.Weight is not null && s.Marker != SetMarker.WarmUp)
                .Select(s => (e.ExerciseId, Kg: s.TotalKg!.Value, Set: s, Date: LocalDays.Of(w.LoggedAt, zone)))))
            .GroupBy(x => x.ExerciseId)
            .Select(g => (Id: g.Key, Best: g.MaxBy(x => x.Kg), Rows: g))
            .Where(x => bestBefore.TryGetValue(x.Id, out var prev) && HeaviestLift.Of(x.Rows.Select(r => r.Set)).Beats(prev))
            .Select(x => (x.Id, x.Best, Prev: bestBefore[x.Id].TotalKg, Date: x.Rows.First(r => r.Kg == x.Best.Kg).Date))
            .Where(x => exercises.ContainsKey(x.Id))
            .Select(x => new PeriodPr(x.Id, exercises[x.Id].Name, decimal.Round(x.Best.Kg, 2), decimal.Round(x.Prev, 2), x.Date, ClearGain(sessions, x.Id, from, to)))
            .OrderBy(p => p.Date).ThenBy(p => p.ExerciseName, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    /// <summary>The best estimated 1RM of every session, per exercise (#327).</summary>
    private static Dictionary<Guid, List<NoiseReading>> E1rmSessions(IReadOnlyList<LoggedWorkoutData> workouts, TimeZoneInfo zone) =>
        workouts
            .SelectMany(w => w.LoggedExercises.Select(e => (e.ExerciseId, Date: LocalDays.Of(w.LoggedAt, zone), Best: e.Sets
                .Where(s => s is { Weight: not null, Reps: > 0 } && s.Marker != SetMarker.WarmUp && s.Type != ExerciseType.Cardio)
                .Select(s => (double)InsightSeries.E1rm(s.TotalKg!.Value, s.Reps!.Value, s.Rir))
                .DefaultIfEmpty(0).Max())))
            .Where(x => x.Best > 0)
            .GroupBy(x => x.ExerciseId)
            .ToDictionary(g => g.Key, g => g.GroupBy(x => x.Date).Select(d => new NoiseReading(d.Key, d.Max(x => x.Best))).ToList());

    private static bool? ClearGain(Dictionary<Guid, List<NoiseReading>>? sessions, Guid exerciseId, DateOnly from, DateOnly to)
    {
        if (sessions is null || !sessions.TryGetValue(exerciseId, out var readings)) return null;
        var now = readings.Where(r => r.Date >= from && r.Date <= to).Select(r => r.Value).DefaultIfEmpty(0).Max();
        var before = readings.Where(r => r.Date < from).Select(r => r.Value).DefaultIfEmpty(0).Max();
        // The wobble is measured on what came before, so the change being judged can't widen its own yardstick.
        return now <= 0 || before <= 0 ? null : ToTag(NoiseFloor.Judge(now - before, readings.Where(r => r.Date < from), from.AddDays(-1)));
    }

    private static bool? ToTag(ChangeVerdict verdict) => verdict == ChangeVerdict.Unknown ? null : verdict == ChangeVerdict.Clear;

    private static Dictionary<Guid, HeaviestLift> BestKgPerExercise(IEnumerable<LoggedWorkoutData> logs) =>
        logs
            .SelectMany(l => l.LoggedExercises)
            .SelectMany(e => e.Sets
                .Where(s => s.Weight is not null && s.Marker != SetMarker.WarmUp)
                .Select(s => (e.ExerciseId, Set: s)))
            .GroupBy(x => x.ExerciseId)
            .ToDictionary(g => g.Key, g => HeaviestLift.Of(g.Select(x => x.Set)));

    private static GoalProgress? BuildGoal(int weekly, int days, int activeDays)
    {
        if (weekly <= 0) return null;
        var target = Math.Max(1, (int)Math.Round(weekly * days / 7m, MidpointRounding.AwayFromZero));
        return new GoalProgress(weekly, target, activeDays, activeDays >= target);
    }

    /// <summary>Mean per figure; health figures only over the periods that have them.</summary>
    private static PeriodMetrics Average(IReadOnlyList<PeriodMetrics> periods)
    {
        if (periods.Count == 0)
            return new PeriodMetrics(0, 0, 0, 0, [], new CardioSummary(0, 0, 0), new HealthSummary(null, null, null, null, null));

        decimal Mean(Func<PeriodMetrics, decimal> pick) => decimal.Round(periods.Average(pick), 1);
        decimal? MeanHealth(Func<HealthSummary, decimal?> pick) => MeanOrNull(periods.Select(p => pick(p.Health)).OfType<decimal>().ToList());

        var groups = periods
            .SelectMany(p => p.SetsByMuscleGroup)
            .Select(g => g.MuscleGroup)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(name => new MuscleGroupSets(name, decimal.Round(
                periods.Sum(p => p.SetsByMuscleGroup.FirstOrDefault(g => g.MuscleGroup.Equals(name, StringComparison.OrdinalIgnoreCase))?.Sets ?? 0) / periods.Count, 1)))
            .OrderByDescending(g => g.Sets).ThenBy(g => g.MuscleGroup, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new PeriodMetrics(
            Mean(p => p.Sessions), Mean(p => p.ActiveDays), Mean(p => p.Sets), Mean(p => p.VolumeKg),
            groups,
            new CardioSummary(Mean(p => p.Cardio.Sessions), Mean(p => p.Cardio.DistanceKm), Mean(p => p.Cardio.DurationMinutes)),
            new HealthSummary(
                MeanHealth(h => h.AvgSleepMinutes), MeanHealth(h => h.AvgRestingHr), MeanHealth(h => h.AvgSteps),
                MeanHealth(h => h.WeightKg), MeanHealth(h => h.WeightChangeKg)));
    }

    private static decimal? MeanOrNull(IReadOnlyCollection<decimal> values) =>
        values.Count == 0 ? null : decimal.Round(values.Average(), 1);

    private static bool InRange(DateTime loggedAt, DateOnly from, DateOnly to, TimeZoneInfo zone) =>
        loggedAt >= ToUtc(from, zone) && loggedAt < ToUtc(to.AddDays(1), zone);

    private static DateTime ToUtc(DateOnly date, TimeZoneInfo zone) => LocalDays.StartUtc(date, zone);

    private static decimal ToKm(DistanceData distance) => distance.Unit == DistanceUnit.Miles ? distance.Value * MilesToKm : distance.Value;
}
