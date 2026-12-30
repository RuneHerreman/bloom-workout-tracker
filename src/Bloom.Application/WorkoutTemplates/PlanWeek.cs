using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.WorkoutTemplates;

/// <param name="Today">The client's date; the week runs Monday to Sunday around it.</param>
public sealed record PlanWeekInput(DateOnly Today);

/// <param name="Plan">Null when Training science is off.</param>
public sealed record PlanWeekOutput(WeekPlanData? Plan);

/// <param name="Goal">Workout days a week the user aims for; null when Goals is off or there is no goal.</param>
/// <param name="Trained">Days trained this week so far.</param>
/// <param name="SessionsNeeded">Days still needed to reach the goal; null without a goal.</param>
/// <param name="DaysLeft">Days of this week still free to train on (today counts unless it already has a workout).</param>
/// <param name="Reachable">Whether the goal can still be reached this week; null without a goal.</param>
/// <param name="LowReadiness">Readiness is low, so the first session waits a day when the week allows it.</param>
/// <param name="Summary">The answer in one sentence.</param>
/// <param name="Sessions">The sessions still needed this week, or only the next one without a goal (or when it can't be reached).</param>
public sealed record WeekPlanData(
    int? Goal, int Trained, int? SessionsNeeded, int DaysLeft, bool? Reachable, bool LowReadiness, string Summary,
    IReadOnlyList<PlannedSessionData> Sessions);

/// <param name="Ready">The template's muscles are (nearly) all rested by that day, as for Up next.</param>
/// <param name="ReadyAt">Not ready: when its recovering muscles are rested (UTC).</param>
/// <param name="MovedForReadiness">It was put a day later because readiness is low.</param>
public sealed record PlannedSessionData(DateOnly Day, Guid TemplateId, string Name, bool Ready, DateTime? ReadyAt, bool MovedForReadiness);

/// <summary>
/// Can I still hit my week, and on which days with which template (#301)? The sessions still needed for the weekly goal
/// (<see cref="User.ActiveDays"/>, workout days Monday to Sunday) spread over the days left: each on the earliest day a template's
/// muscles are rested by (<see cref="MuscleRecovery"/>, sessions at noon UTC, or now for today), picked the way Up next picks
/// (<see cref="GetUpNext"/>), with the sessions planned before it counted as trained. Low readiness puts the first one a day
/// later when the week leaves room. Without a goal (or Goals off) only the next session is planned.
/// </summary>
public class PlanWeek(
    IUnitOfWork uow, ICurrentUser currentUser, IFindWorkoutTemplatesQuery templatesQuery, IFindLoggedWorkoutsQuery workoutsQuery,
    ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery,
    IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> readiness, TimeProvider time)
    : IUseCase<PlanWeekInput, PlanWeekOutput>
{
    private static readonly TimeSpan Lookback = TimeSpan.FromDays(4);
    private static readonly TimeOnly SessionTime = new(12, 0);

    public async Task<PlanWeekOutput> Execute(PlanWeekInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        var preferences = user.Preferences;
        if (!preferences.TrainingScienceModule) return new PlanWeekOutput(null);

        var userId = currentUser.UserId.Value;
        var today = input.Today;
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var sunday = monday.AddDays(6);
        var now = time.GetUtcNow().UtcDateTime;
        // Days are the person's own, as everywhere else in Bloom.
        var zone = LocalDays.ZoneOf(user);

        var workouts = await workoutsQuery.FetchWhen(userId, WorkoutKinds.Workout, ct);
        var trainedDays = workouts.Select(w => LocalDays.Of(w.LoggedAt, zone)).Where(d => d >= monday && d <= sunday).ToHashSet();
        var first = trainedDays.Contains(today) ? today.AddDays(1) : today;
        var weekDays = Days(first, sunday);
        var goal = preferences.GoalsModule && user.ActiveDays > 0 ? user.ActiveDays : (int?)null;
        var needed = goal is { } g ? Math.Max(0, g - trainedDays.Count) : (int?)null;
        var reachable = needed is { } n ? n <= weekDays.Count : (bool?)null;
        var low = (await readiness.Execute(new GetSessionReadinessInput(today), ct)).Low;

        var templates = (await templatesQuery.Fetch(t => t.UserId == userId, ct)).Where(t => t.TemplateExercises.Count > 0).ToList();
        var sets = await setsQuery.Fetch(userId, WorkoutKinds.Workout, now - Lookback, ct);
        var ids = templates.SelectMany(t => t.TemplateExercises.Select(e => e.ExerciseId)).Concat(sets.Select(s => s.ExerciseId)).Distinct().ToList();
        var muscles = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => e.TargetMuscles);
        var lastDone = workouts.GroupBy(w => GetUpNext.Key(w.Name)).ToDictionary(g => g.Key, g => g.Max(w => w.LoggedAt));

        var planner = new Planner(
            [.. templates.Select(t => new Candidate(t, GetUpNext.Weights(t, muscles), LowerBody(t, muscles)))],
            new Dictionary<string, DateTime>(MuscleRecovery.RestedAt(sets, muscles, preferences.RecoverySpeed), StringComparer.OrdinalIgnoreCase),
            lastDone, preferences.RecoverySpeed, now, zone);

        // A week to plan in: the goal's sessions in the days left, else the next one (which may be next week).
        var planGoal = needed is > 0 && reachable == true;
        var sessions = templates.Count == 0 ? []
            : planGoal ? planner.Plan(weekDays, needed!.Value, low)
            : planner.Plan(Days(first, first.AddDays(6)), 1, low);

        return new PlanWeekOutput(new WeekPlanData(
            goal, trainedDays.Count, needed, weekDays.Count, reachable, low,
            Summary(goal, trainedDays.Count, needed, weekDays.Count, templates.Count, sessions), sessions));
    }

    private static string Summary(int? goal, int trained, int? needed, int daysLeft, int templates, IReadOnlyList<PlannedSessionData> sessions)
    {
        var start = goal switch
        {
            null => "No weekly goal, so only the next session.",
            _ when needed == 0 => $"Weekly goal reached: {trained} of {goal} days.",
            _ when needed > daysLeft =>
                $"Your goal of {goal} days can't be reached this week any more: {needed} more {Plural(needed!.Value, "day")} needed and {daysLeft} {Plural(daysLeft, "day")} left.",
            _ => $"{needed} more {Plural(needed!.Value, "session")} for your goal of {goal} days, {daysLeft} {Plural(daysLeft, "day")} left.",
        };
        if (templates == 0) return $"{start} There are no templates with exercises to plan with yet.";
        var moved = sessions.FirstOrDefault()?.MovedForReadiness == true ? " Readiness is low, so the first session waits a day." : "";
        return start + moved;
    }

    private static string Plural(int count, string word) => count == 1 ? word : word + "s";

    private static List<DateOnly> Days(DateOnly from, DateOnly to) =>
        [.. Enumerable.Range(0, Math.Max(0, to.DayNumber - from.DayNumber + 1)).Select(from.AddDays)];

    /// <summary>The template's muscles a lower-body compound in it trains (they need longer).</summary>
    private static HashSet<string> LowerBody(WorkoutTemplateData template, IReadOnlyDictionary<Guid, IReadOnlyList<TargetMuscleData>> muscles)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var exercise in template.TemplateExercises)
            if (muscles.TryGetValue(exercise.ExerciseId, out var targets) && MuscleRecovery.IsLowerBodyCompound(targets))
                foreach (var m in targets)
                    set.Add(MuscleTree.Canonical(m.Value) ?? m.Value.Trim());
        return set;
    }

    private sealed record Candidate(WorkoutTemplateData Template, Dictionary<string, double> Weights, HashSet<string> LowerBody);

    private sealed class Planner(
        IReadOnlyList<Candidate> candidates, Dictionary<string, DateTime> restedAt, Dictionary<string, DateTime> lastDone,
        Domain.Users.ValueObjects.RecoverySpeed speed, DateTime now, TimeZoneInfo zone)
    {
        private readonly double _window = MuscleRecovery.BaseHours * MuscleRecovery.SpeedFactor(speed);

        public List<PlannedSessionData> Plan(IReadOnlyList<DateOnly> days, int count, bool low)
        {
            var plan = new List<PlannedSessionData>();
            var from = 0;
            for (var k = 0; k < count && from < days.Count; k++)
            {
                // The latest day that still leaves one day for each session after it.
                var latest = Math.Max(from, days.Count - (count - k));
                var i = from;
                while (i < latest && !Pick(At(days[i])).Ready) i++;
                var moved = k == 0 && low && i < latest;
                if (moved) i++;

                var at = At(days[i]);
                var pick = Pick(at);
                plan.Add(new PlannedSessionData(days[i], pick.Candidate.Template.Id, pick.Candidate.Template.Name, pick.Ready,
                    pick.Ready ? null : pick.ReadyAt, moved));
                Train(pick.Candidate, at);
                from = i + 1;
            }
            return plan;
        }

        private DateTime At(DateOnly day)
        {
            // Noon on the person's own day, in UTC like the rested-at times; today after noon is now.
            var noon = LocalDays.StartUtc(day, zone) + SessionTime.ToTimeSpan();
            return LocalDays.Of(now, zone) == day && now > noon ? now : noon;
        }

        /// <summary>As Up next ranks: ready and done longest ago, then ready and never done, then the most rested.</summary>
        private (Candidate Candidate, bool Ready, DateTime? ReadyAt) Pick(DateTime at)
        {
            var scored = candidates.Select(c =>
            {
                double total = 0, score = 0;
                DateTime? readyAt = null;
                foreach (var (muscle, weight) in c.Weights)
                {
                    var left = restedAt.TryGetValue(muscle, out var r) ? Math.Max(0, (r - at).TotalHours) : 0;
                    total += weight;
                    score += weight * Math.Clamp(1 - left / _window, 0, 1);
                    if (left > 0 && (readyAt is null || r > readyAt)) readyAt = r;
                }
                var share = total > 0 ? score / total : 0;
                DateTime? done = lastDone.TryGetValue(GetUpNext.Key(c.Template.Name), out var d) ? d : null;
                return (Candidate: c, Share: share, Done: done, ReadyAt: readyAt);
            }).ToList();

            int Rank(double share, DateTime? done) => share >= GetUpNext.ReadyShare ? (done is null ? 1 : 0) : 2;
            var best = scored
                .OrderBy(x => Rank(x.Share, x.Done))
                .ThenByDescending(x => Rank(x.Share, x.Done) == 2 ? x.Share : 0)
                .ThenBy(x => x.Done ?? DateTime.MinValue)
                .First();
            return (best.Candidate, best.Share >= GetUpNext.ReadyShare, best.ReadyAt);
        }

        /// <summary>A planned session counts as done: its muscles recover from it and it moves to the back of the rotation.</summary>
        private void Train(Candidate c, DateTime at)
        {
            foreach (var (muscle, weight) in c.Weights)
            {
                var hours = MuscleRecovery.Hours(new MuscleWork(weight, MuscleRecovery.UnknownRir, c.LowerBody.Contains(muscle)), speed);
                var rested = at.AddHours(hours);
                if (!restedAt.TryGetValue(muscle, out var r) || rested > r) restedAt[muscle] = rested;
            }
            lastDone[GetUpNext.Key(c.Template.Name)] = at;
        }
    }
}
