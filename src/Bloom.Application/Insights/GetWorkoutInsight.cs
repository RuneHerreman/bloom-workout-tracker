using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Injuries;
using Bloom.Application.SickDays;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

public sealed record GetWorkoutInsightInput(Guid WorkoutId);

/// <param name="Insight">Null when there's nothing to say, or when Training science or Insights is switched off.</param>
public sealed record GetWorkoutInsightOutput(WorkoutInsightData? Insight);

/// <summary>How a session's main lift went against the trend going into it.</summary>
/// <param name="ExerciseId">The lift of this session that was trained most often.</param>
/// <param name="Percent">The best estimated one rep max, above (or below) what the weeks before it pointed to.</param>
/// <param name="Spread">How far sessions of this lift usually are from their trend, in percent.</param>
/// <param name="Days">How many earlier days the trend is based on.</param>
/// <param name="Hrv">Below, Within or Above your normal range that day; null when unknown or switched off.</param>
public sealed record WorkoutInsightData(Guid ExerciseId, double Percent, double Spread, int Days, string? Hrv);

/// <summary>One session against the trend of its main lift (#91). The trend only looks back, so the note doesn't change later on.</summary>
public class GetWorkoutInsight(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery, ReadinessOptions readiness)
    : IUseCase<GetWorkoutInsightInput, GetWorkoutInsightOutput>
{
    /// <summary>How far back the trend looks.</summary>
    public const int TrendDays = 56;
    /// <summary>A trend needs this many earlier days, and the usual spread this many sessions.</summary>
    public const int MinDays = 5;

    public async Task<GetWorkoutInsightOutput> Execute(GetWorkoutInsightInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var p = found.Value.Preferences;
        if (!p.TrainingScienceModule || !p.Insights) return new GetWorkoutInsightOutput(null);

        var sets = await setsQuery.Fetch(currentUser.UserId.Value, WorkoutKinds.Workout, null, ct);
        var session = sets.Where(s => s.WorkoutId == input.WorkoutId).ToList();
        if (session.Count == 0) return new GetWorkoutInsightOutput(null);
        var day = session[0].Day;
        var lifts = session.Select(s => s.ExerciseId).ToHashSet();
        var from = day.AddDays(-GetAssociations.WindowDays);
        var injured = await InjurySet.Of(uow, found.Value, ct);

        // Up to this session: what came after it isn't part of the trend going in.
        // Per rep band where the lift splits, as the insights do: a light day against the heavy days' trend reads as weaker.
        var history = GetAssociations.StrengthByBand(sets.Where(s =>
                lifts.Contains(s.ExerciseId) && s.Day >= from && s.Day <= day && !injured.Affects(s.ExerciseId, s.Day)))
            .Select(l => (Lift: l.Key, Days: l.Value.SelectMany(b => b.Keys).Distinct().Count(),
                ByDay: l.Value.Where(b => b.ContainsKey(day)).MaxBy(b => b.Count)))
            .Where(l => l.ByDay is not null)
            .OrderByDescending(l => l.Days).ThenBy(l => l.Lift)
            .Select(l => (l.Lift, l.ByDay!));
        foreach (var (lift, byDay) in history)
        {
            if (OffTrend(byDay, day) is not { } off) continue;
            var errors = byDay.Keys.Where(d => d < day).Select(d => OffTrend(byDay, d)?.Ln).OfType<double>().ToList();
            if (errors.Count < MinDays) continue;
            var spread = Math.Sqrt(errors.Average(e => e * e));
            return new GetWorkoutInsightOutput(new WorkoutInsightData(lift, Percent(off.Ln), Percent(spread), off.Days, await Hrv(found.Value, day, ct)));
        }
        return new GetWorkoutInsightOutput(null);
    }

    private async Task<string?> Hrv(User user, DateOnly day, CancellationToken ct)
    {
        if (!user.Preferences.HealthDataModule || user.Preferences.MutedInsightTopics.Contains(InsightTopic.Hrv)) return null;
        var signals = (await GetReadiness.For(uow, currentUser.UserId, day, readiness, await SickDaySet.Of(uow, user, ct), ct)).Signals;
        return signals.Single(s => s.Signal == "Hrv").State;
    }

    /// <summary>How far (in ln) a day is from a line through the weeks before it, recent ones counting most.</summary>
    private static (double Ln, int Days)? OffTrend(Dictionary<DateOnly, double> byDay, DateOnly day)
    {
        double w = 0, wt = 0, wtt = 0, wv = 0, wtv = 0;
        var days = 0;
        foreach (var (date, v) in byDay)
        {
            double t = date.DayNumber - day.DayNumber;
            if (t >= 0 || t <= -TrendDays) continue;
            var weight = Math.Pow(1 - Math.Pow(-t / TrendDays, 3), 3);
            days++;
            w += weight;
            wt += weight * t;
            wtt += weight * t * t;
            wv += weight * v;
            wtv += weight * t * v;
        }
        var spread = w * wtt - wt * wt;
        return days < MinDays || spread <= 0 ? null : (byDay[day] - (wtt * wv - wt * wtv) / spread, days);
    }

    private static double Percent(double ln) => Math.Round((Math.Exp(ln) - 1) * 100, 1);
}
