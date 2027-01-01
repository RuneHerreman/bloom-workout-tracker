using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Programs;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.SessionPlans;

/// <param name="Date">The client's day the session is for: today, or a day of the program further on.</param>
public sealed record GetSessionPlanInput(Guid TemplateId, DateOnly Date);

/// <param name="Weights">Weight suggestions are on (Training science and Feedback → Weight suggestions): sets carry weights.</param>
/// <param name="ProgramWeek">The week of the running program this day falls in (1-based), when the template is on it.</param>
public sealed record GetSessionPlanOutput(
    Guid TemplateId, string Name, DateOnly Date, bool Weights, int? ProgramWeek, bool Deload,
    SessionAdviceData? Advice, IReadOnlyList<SessionPlanExerciseData> Exercises);

/// <param name="Low">Readiness is low, so weights are held at last time's.</param>
/// <param name="ExtraRir">After a break: this many more reps in reserve, and a set less on longer exercises.</param>
public sealed record SessionAdviceData(bool Low, IReadOnlyList<string> Reasons, int ExtraRir, int BreakDays);

/// <param name="Missing">Why some sets have no weight: NoHistory or TooManyReps; null when all have one (or weights are off).</param>
/// <param name="WeightStep">What the weights are rounded down to, in <paramref name="WeightUnit"/>; null when weights are off.</param>
/// <param name="LearnedWeightStep">The step learned from recent logs; null when they can't say.</param>
/// <param name="ChosenWeightStep">The step set for this exercise by the user; null = learned, else 2.5 kg / 5 lb.</param>
/// <param name="CalibrationSets">How many of your own sets tuned the formula for this exercise; 0 = the average formula.</param>
public sealed record SessionPlanExerciseData(
    Guid ExerciseId, string Name, int Order, string? Note, IReadOnlyList<string> Gear, PlanGroup? Group,
    LoadStyle LoadStyle, int BackOffPercent, string WeightUnit, string? Missing, double RepsFactor, int CalibrationSets,
    IReadOnlyList<SessionPlanSetData> Sets,
    double? WeightStep = null, double? LearnedWeightStep = null, double? ChosenWeightStep = null);

/// <summary>A superset or circuit the exercise is part of: its letter and place (A1, A2, …).</summary>
public sealed record PlanGroup(string Letter, int Position);

/// <param name="Weight">To log, in <see cref="SessionPlanExerciseData.WeightUnit"/>: on a bodyweight exercise the weight added.</param>
/// <param name="Rir">The reps in reserve to aim for; null on a back-off set (lighter on purpose) and a warm-up.</param>
/// <param name="Marker">WarmUp, DropSet or Failure; null = a working set.</param>
public sealed record SessionPlanSetData(int Order, string? Marker, ExerciseType Type, int? Reps, int? Rir, decimal? Weight,
    TimeSpan? Duration, decimal? Distance, string? DistanceUnit);

/// <summary>
/// A template as a session on a given day, set by set (#89): the running program's week, warm-ups, and suggested weights
/// from the person's logs. The app shows it on the program and template pages, starts a log from it and keeps it for
/// offline use; MCP's <c>get_session_plan</c> reads the same.
/// </summary>
public class GetSessionPlan(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IFindWorkoutTemplatesQuery templates,
    ISearchExerciseCatalogQuery catalog,
    ITrainingSetsQuery setsQuery,
    IUseCase<ListProgramsInput, ListProgramsOutput> programs,
    IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> readiness)
    : IUseCase<GetSessionPlanInput, GetSessionPlanOutput>
{
    public async Task<GetSessionPlanOutput> Execute(GetSessionPlanInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        var template = (await templates.Fetch(t => t.Id == input.TemplateId && t.UserId == userId.Value, ct)).FirstOrDefault()
            ?? throw new WorkoutTemplateNotFoundException($"Template not found | User: {userId.Value} - Template: {input.TemplateId}");
        var (p, settings, easing, allSets) = await Context(uow, userId, setsQuery, readiness, input.Date, ct);

        ProgramWeekData? week = null;
        ProgramDayData? day = null;
        int weekNumber = 0;
        if (p.ProgramsModule)
        {
            var running = (await programs.Execute(new ListProgramsInput(), ct)).Programs
                .FirstOrDefault(pr => pr.StartDate is not null && pr.Days.Any(d => d.TemplateId == template.Id));
            if (running is not null) week = SessionPlanner.WeekOf(running, input.Date, out weekNumber);
            if (week is not null) day = SessionPlanner.DayOf(running!, template.Id, input.Date);
        }

        var ids = template.TemplateExercises.Select(e => e.ExerciseId).ToHashSet();
        var names = (await catalog.Fetch(e => ids.Contains(e.Id), ct)).ToDictionary(e => e.Id);

        var exercises = template.TemplateExercises.OrderBy(e => e.Order).Select((e, i) =>
        {
            var name = names.GetValueOrDefault(e.ExerciseId)?.Name ?? "";
            var legs = names.GetValueOrDefault(e.ExerciseId)?.TargetMuscles.FirstOrDefault() is { } main && MuscleTree.AreaOf(main.Value) == "Legs";
            // Cardio on its own goes as far as the day asks.
            var alone = template.TemplateExercises.Count == 1 || e.Sets.All(s => s.Type != ExerciseType.Cardio);
            var sets = SessionPlanner.ApplyWeek(e.Sets, week);
            if (alone) sets = SessionPlanner.ApplyDay(sets, day, week, legs);
            var plan = SessionPlanner.Exercise(e, name, sets, Past(allSets.Where(s => s.ExerciseId == e.ExerciseId)), settings, easing, input.Date);
            return new SessionPlanExerciseData(e.ExerciseId, name, i + 1, e.Note, e.Gear, e.Group is { } g ? new PlanGroup(g.Letter, g.Position) : null, plan.LoadStyle, plan.BackOffPercent,
                plan.WeightUnit, plan.Missing, plan.Calibration.Factor, plan.Calibration.Sets,
                [.. plan.Sets.Select((s, j) => new SessionPlanSetData(j + 1, s.Marker?.ToString(), s.Type, s.Reps, s.Rir, s.Weight, s.Duration, s.Distance, s.DistanceUnit))],
                plan.WeightStep, plan.LearnedWeightStep, plan.ChosenWeightStep);
        }).ToList();

        var advice = easing.Low || easing.BreakDays > 0 ? new SessionAdviceData(easing.Low, easing.Reasons, easing.ExtraRir, easing.BreakDays) : null;
        return new GetSessionPlanOutput(template.Id, template.Name, input.Date, settings.Weights, week is null ? null : weekNumber,
            week?.Deload ?? false, advice, exercises);
    }

    /// <summary>What every plan starts from: the settings, how to ease the session and the sets logged up to that day.</summary>
    internal static async Task<(UserPreferences Preferences, PlanSettings Settings, SessionEasing Easing, List<TrainingSetData> Sets)> Context(
        IUnitOfWork uow, UserId userId, ITrainingSetsQuery setsQuery,
        IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> readiness, DateOnly date, CancellationToken ct)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        var p = user.Value.Preferences;
        var settings = new PlanSettings(p.TrainingScienceModule && p.AdjustedWeightSuggestions, p.LoadStyle, p.BackOffPercent, p.WarmUpSets, p.ExerciseWeightSteps);
        var cutoff = date.AddDays(1);
        var sets = (await setsQuery.Fetch(userId.Value, WorkoutKinds.Workout, null, ct)).Where(s => s.Day < cutoff).ToList();
        var easing = SessionEasing.None;
        if (settings.Weights)
        {
            var ready = await readiness.Execute(new GetSessionReadinessInput(date), ct);
            var (extra, breakDays) = SessionPlanner.EaseBackIn(sets.Where(s => s.Type != ExerciseType.Cardio).Select(s => s.Day), date);
            easing = new SessionEasing(ready.Low, ready.Reasons, extra, breakDays);
        }
        return (p, settings, easing, sets);
    }

    /// <summary>The exercise's working sets per session, newest first, in the unit of the newest one.</summary>
    internal static ExercisePast? Past(IEnumerable<TrainingSetData> sets)
    {
        var working = sets
            .Where(s => s.Type != ExerciseType.Cardio && s.Marker is not (SetMarker.WarmUp or SetMarker.DropSet)
                && s.Reps is > 0 && s.TotalKg is > 0)
            .ToList();
        if (working.Count == 0) return null;
        var sessions = working.GroupBy(s => s.WorkoutId)
            .Select(g => g.ToList())
            .OrderByDescending(g => g[0].LoggedAt)
            .ToList();
        var newest = sessions[0][0];
        var unit = newest.Weight?.Unit == WeightUnit.Lbs ? "lbs" : "kg";
        // In the unit the plan is in: a set logged in the other unit is converted, so history in both still counts.
        double InUnit(decimal kg) => unit == "lbs" ? (double)kg / 0.45359237 : (double)kg;
        var strength = sessions.Select(g => (IReadOnlyList<StrengthSet>)[.. g.Select(s => new StrengthSet(s.Day, InUnit(s.TotalKg!.Value), s.Reps!.Value, s.Rir))]).ToList();
        var own = newest.LoadKg is { } load ? (double?)InUnit(load - (newest.Weight?.Kg ?? 0)) : null;
        var calibration = Calibration.Fit(strength.Select(s => s[0]));
        // What was typed in this unit: a converted weight says nothing about the steps you can load.
        var recent = sessions.Take(SessionPlanner.StepSessions).SelectMany(g => g)
            .Where(s => s.Weight is { } w && (w.Unit == WeightUnit.Lbs) == (unit == "lbs"))
            .Select(s => (double)s.Weight!.Value)
            .ToList();
        return new ExercisePast(unit, strength, own, calibration, recent);
    }
}
