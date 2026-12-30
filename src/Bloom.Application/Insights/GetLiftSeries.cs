using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Insights;

/// <param name="ExerciseId">The lift to chart; null for the one trained in the most sessions.</param>
/// <param name="From">First day (inclusive); null for everything since the first logged set.</param>
/// <param name="To">Last day (inclusive).</param>
public sealed record GetLiftSeriesInput(Guid? ExerciseId, DateOnly? From, DateOnly To);

/// <param name="Sessions">Sessions in the period.</param>
/// <param name="CurrentE1rmKg">The estimated 1RM of the last session in the period.</param>
/// <param name="ChangePct">From the first to the last session in the period; null with fewer than two.</param>
/// <param name="Spark">The estimated 1RM of the last (up to) 12 sessions, oldest first.</param>
public sealed record LiftSummary(Guid ExerciseId, string Name, int Sessions, decimal CurrentE1rmKg, decimal? ChangePct, IReadOnlyList<decimal> Spark);

/// <param name="E1rmKg">The session's best estimated 1RM (weight, reps and reps in reserve).</param>
/// <param name="HeaviestKg">The heaviest working set, with the reps done at it.</param>
/// <param name="IsRecord">The best estimate so far (the first session ever doesn't count). A bodyweight exercise has to beat it at the same body weight too.</param>
public sealed record LiftSession(Guid WorkoutId, DateOnly Date, decimal E1rmKg, decimal HeaviestKg, int RepsAtHeaviest, int Sets, decimal VolumeKg, bool IsRecord);

/// <param name="Lifts">Every weighted lift trained in the period, most sessions first: the picker.</param>
/// <param name="Selected">The lift <see cref="Sessions"/> belong to; null when nothing was lifted.</param>
public sealed record GetLiftSeriesOutput(DateOnly From, DateOnly To, IReadOnlyList<LiftSummary> Lifts, Guid? Selected, IReadOnlyList<LiftSession> Sessions);

/// <summary>Estimated 1RM per session for one lift, plus every lift's summary for the picker.</summary>
public class GetLiftSeries(ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery)
    : IUseCase<GetLiftSeriesInput, GetLiftSeriesOutput>
{
    private const int SparkSessions = 12;

    public async Task<GetLiftSeriesOutput> Execute(GetLiftSeriesInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId.Value;
        var sets = await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct);
        var (from, to) = InsightSeries.Period(input.From, input.To, InsightBucket.Week, sets);

        // Every session of every weighted lift, all time: records need what came before the period.
        var sessions = sets
            .Where(s => InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio && s.TotalKg is > 0 && s.Reps is > 0)
            .GroupBy(s => (s.WorkoutId, s.ExerciseId))
            .Select(g => (g.Key.ExerciseId, Session: ToSession(g.Key.WorkoutId, g.ToList()), Best: g.MaxBy(E1rm)!))
            .GroupBy(x => x.ExerciseId)
            .ToDictionary(g => g.Key, g => MarkRecords(g.Select(x => (x.Session, x.Best)).OrderBy(x => x.Session.Date).ToList()));

        var ids = sessions.Keys.ToList();
        var names = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => e.Name);

        var lifts = sessions
            .Select(kv => (Id: kv.Key, InPeriod: kv.Value.Where(s => s.Date >= from && s.Date <= to).ToList()))
            .Where(x => x.InPeriod.Count > 0 && names.ContainsKey(x.Id))
            .Select(x => new LiftSummary(
                x.Id, names[x.Id], x.InPeriod.Count,
                x.InPeriod[^1].E1rmKg,
                x.InPeriod.Count < 2 ? null : decimal.Round((x.InPeriod[^1].E1rmKg - x.InPeriod[0].E1rmKg) / x.InPeriod[0].E1rmKg * 100, 1),
                x.InPeriod.TakeLast(SparkSessions).Select(s => s.E1rmKg).ToList()))
            .OrderByDescending(l => l.Sessions).ThenBy(l => l.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var selected = input.ExerciseId is { } asked && sessions.ContainsKey(asked) && names.ContainsKey(asked)
            ? asked
            : lifts.FirstOrDefault()?.ExerciseId;
        var points = selected is { } id
            ? sessions[id].Where(s => s.Date >= from && s.Date <= to).ToList()
            : [];

        return new GetLiftSeriesOutput(from, to, lifts, selected, points);
    }

    private static LiftSession ToSession(Guid workoutId, List<TrainingSetData> sets)
    {
        var heaviest = sets.MaxBy(InsightSeries.Kg)!;
        var best = sets.Max(E1rm);
        return new LiftSession(
            workoutId,
            sets[0].Day,
            decimal.Round(best, 1),
            decimal.Round(InsightSeries.Kg(heaviest), 2),
            heaviest.Reps!.Value,
            sets.Count,
            decimal.Round(sets.Sum(s => s.Reps!.Value * InsightSeries.Kg(s)), 1),
            false);
    }

    private static decimal E1rm(TrainingSetData s) => InsightSeries.E1rm(InsightSeries.Kg(s), s.Reps!.Value, s.Rir);

    private static List<LiftSession> MarkRecords(List<(LiftSession Session, TrainingSetData Best)> sessions)
    {
        var (best, own) = (0m, 0m);
        return sessions.Select((x, i) =>
        {
            var (session, set) = x;
            var logged = set.Weight?.Kg ?? 0;
            // On a bodyweight exercise the same reps are worth more on a heavy day: they have to be better at the old body weight too.
            var record = i > 0 && session.E1rmKg > best
                && decimal.Round(InsightSeries.E1rm(Math.Max(0, own + logged), set.Reps!.Value, set.Rir), 1) > best;
            if (session.E1rmKg > best) (best, own) = (session.E1rmKg, InsightSeries.Kg(set) - logged);
            return session with { IsRecord = record };
        }).ToList();
    }
}
