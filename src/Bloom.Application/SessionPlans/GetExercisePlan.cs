using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.SessionPlans;

/// <param name="Reps">The working sets' reps, in order; left out: last session's (one set when there was none).</param>
/// <param name="Rir">The RIR to aim for on every working set; null: last session's.</param>
public sealed record GetExercisePlanInput(Guid ExerciseId, DateOnly Date, IReadOnlyList<int>? Reps = null, int? Rir = null);

public sealed record GetExercisePlanOutput(bool Weights, SessionPlanExerciseData Exercise);

/// <summary>
/// One exercise as <see cref="GetSessionPlan"/> would plan it, for an exercise added to (or swapped into) a session under
/// way: warm-ups and a weight per set, eased like the session.
/// </summary>
public class GetExercisePlan(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery catalog,
    ITrainingSetsQuery setsQuery,
    IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> readiness)
    : IUseCase<GetExercisePlanInput, GetExercisePlanOutput>
{
    public async Task<GetExercisePlanOutput> Execute(GetExercisePlanInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        var exercise = (await catalog.Fetch(e => e.Id == input.ExerciseId && (e.OwnerUserId == null || e.OwnerUserId == userId.Value), ct)).FirstOrDefault()
            ?? throw new ExerciseNotFoundException(input.ExerciseId);
        var (_, settings, easing, allSets) = await GetSessionPlan.Context(uow, userId, setsQuery, readiness, input.Date, ct);
        var mine = allSets.Where(s => s.ExerciseId == exercise.Id).ToList();
        var past = GetSessionPlan.Past(mine);

        // Without reps asked for, last session's working sets as they were done.
        var last = mine.Where(s => s.Marker != SetMarker.WarmUp).GroupBy(s => s.WorkoutId).MaxBy(g => g.First().LoggedAt)?.ToList() ?? [];
        var type = Enum.TryParse<ExerciseType>(exercise.Type, out var parsed) ? parsed : ExerciseType.Strength;
        IReadOnlyList<PlannedSetData> sets = input.Reps is { Count: > 0 } reps
            ? [.. reps.Select((r, i) => new PlannedSetData { Type = type, Order = i + 1, Reps = r, Rir = input.Rir })]
            : last.Count > 0
                ? [.. last.Select((s, i) => new PlannedSetData { Type = type, Order = i + 1, Reps = s.Reps, Rir = input.Rir, Marker = s.Marker, Duration = s.Duration })]
                : [new PlannedSetData { Type = type, Order = 1, Rir = input.Rir }];
        var data = new TemplateExerciseData { ExerciseId = exercise.Id, Order = 1, Sets = [.. sets] };
        var plan = SessionPlanner.Exercise(data, exercise.Name, sets, past, settings, easing, input.Date);
        return new GetExercisePlanOutput(settings.Weights, new SessionPlanExerciseData(
            exercise.Id, exercise.Name, 1, null, [], null, plan.LoadStyle, plan.BackOffPercent, plan.WeightUnit, plan.Missing,
            plan.Calibration.Factor, plan.Calibration.Sets,
            [.. plan.Sets.Select((s, j) => new SessionPlanSetData(j + 1, s.Marker?.ToString(), s.Type, s.Reps, s.Rir, s.Weight, s.Duration, s.Distance, s.DistanceUnit))],
            plan.WeightStep, plan.LearnedWeightStep, plan.ChosenWeightStep));
    }
}
