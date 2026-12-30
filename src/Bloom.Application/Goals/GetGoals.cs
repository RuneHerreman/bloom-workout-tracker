using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Bloom.Application.SickDays;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Goals;

/// <param name="Today">The client's date.</param>
public sealed record GetGoalsInput(DateOnly Today);

/// <param name="Goals">Oldest first; null when Goals are switched off.</param>
public sealed record GetGoalsOutput(IReadOnlyList<GoalData>? Goals);

/// <param name="Kind">BodyWeight, BodyFat, Lift, CardioTime, Frequency or Distance.</param>
/// <param name="Target">In kg, %, seconds, sessions a week or km a month, by kind.</param>
/// <param name="Reps">Lift: for how many reps; null = the estimated one rep max.</param>
/// <param name="DistanceKm">CardioTime: over how far.</param>
/// <param name="Periods">Frequency and Distance: how many weeks or months in a row.</param>
/// <param name="Status">Active, Achieved, Missed or Archived.</param>
/// <param name="Announce">Reached, and the user hasn't been told yet (never with the Goal reached notification off).</param>
/// <param name="Progress">Null once archived.</param>
public sealed record GoalData(
    Guid Id, string Kind, decimal Target, Guid? ExerciseId, int? Reps, decimal? DistanceKm, int? Periods,
    DateOnly StartDate, decimal? StartValue, DateOnly? Deadline, string Status, DateOnly? AchievedOn, bool LowerIsBetter, bool Announce, GoalProgressData? Progress);

/// <summary>
/// The user's goals with their progress (#80), worked out from what's logged. This is also where a goal is marked as
/// reached: its date is that of the data, so it doesn't matter when anyone looks, whichever way the data came in.
/// </summary>
public class GetGoals(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery, TimeProvider time, ILogger<GetGoals> logger)
    : IUseCase<GetGoalsInput, GetGoalsOutput>
{
    public async Task<GetGoalsOutput> Execute(GetGoalsInput input, CancellationToken ct = default)
    {
        GoalAccess.EnsureToday(input.Today, time);
        var user = await uow.User(currentUser);
        if (!user.Preferences.GoalsModule) return new GetGoalsOutput(null);

        var goals = await uow.Repo<IGoalRepository>().ForUser(user.Id, ct);
        var open = goals.Where(g => g.ArchivedAt is null).ToList();
        var progress = new Dictionary<GoalId, GoalProgressData>();
        if (open.Count > 0)
        {
            var history = await GoalHistory.Load(uow, setsQuery, user, [.. open.Select(g => g.Target)], open.Min(g => g.StartDate), ct);
            var sick = await SickDaySet.Of(uow, user, ct);
            var injured = await InjurySet.Of(uow, user, ct);
            var changed = false;
            foreach (var goal in open)
            {
                var p = progress[goal.Id] = GoalMath.Of(goal, history.Points(goal.Target), input.Today, user.Preferences.Predictions, sick, injured);
                if (!goal.SetReached(p.ReachedOn)) continue;
                await uow.Save<IGoalRepository>(goal);
                changed = true;
                logger.LogInformation("Goal {GoalId} reached on {Date}", goal.Id.Value, goal.AchievedOn);
            }
            if (changed) await uow.Do(ct);
        }

        return new GetGoalsOutput([.. goals.Select(g => new GoalData(
            g.Id.Value, g.Target.Kind.ToString(), g.Target.Value, g.Target.ExerciseId?.Value, g.Target.Reps, g.Target.DistanceKm, g.Target.Periods,
            g.StartDate, g.StartValue, g.Deadline, g.StatusOn(input.Today).ToString(), g.AchievedOn, g.LowerIsBetter,
            user.Preferences.GoalReachedNotification && g is { AchievedOn: not null, AchievementSeen: false, ArchivedAt: null },
            progress.GetValueOrDefault(g.Id)))]);
    }
}
