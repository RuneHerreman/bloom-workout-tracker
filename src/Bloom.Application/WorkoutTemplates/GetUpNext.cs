using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.WorkoutTemplates;

public sealed record GetUpNextInput;

/// <param name="Next">Null when Training science is off or no template has exercises.</param>
public sealed record GetUpNextOutput(UpNextData? Next);

/// <param name="Exercises">How many exercises the template has.</param>
/// <param name="LastDone">When a workout with the template's name was last logged; null if never.</param>
/// <param name="Ready">(Nearly) all of the template's muscles, weighted by their sets, are rested.</param>
/// <param name="ReadyAt">Not ready: when its recovering muscles are all rested again (UTC). Null when ready.</param>
/// <param name="Rested">The template's rested muscles, most sets first.</param>
/// <param name="Recovering">The template's muscles still recovering, most sets first, with when each is rested.</param>
public sealed record UpNextData(
    Guid TemplateId, string Name, int Exercises, DateTime? LastDone, bool Ready, DateTime? ReadyAt,
    IReadOnlyList<UpNextMuscle> Rested, IReadOnlyList<UpNextMuscle> Recovering);

/// <param name="Sets">Fractional sets the template gives it: 1 per set where it's a main muscle, ½ where it helps.</param>
/// <param name="RestedAt">When it's rested after the last session that trained it (UTC); null when no recent session did.</param>
public sealed record UpNextMuscle(string Muscle, double Sets, DateTime? RestedAt);

/// <summary>
/// The template to do next (#300), for the dashboard's Today card and the assistant alike. Follows the rotation you train: of the
/// templates whose muscles are (nearly) all rested, weighted by the template's fractional sets, the one done longest ago (found by
/// name); templates never logged come after those. If none is ready, the most rested wins. Rested is
/// <see cref="MuscleRecovery.RestedAt"/>: hours per muscle after each session, at the person's recovery speed.
/// </summary>
public class GetUpNext(
    IUnitOfWork uow, ICurrentUser currentUser, IFindWorkoutTemplatesQuery templatesQuery, IFindLoggedWorkoutsQuery workoutsQuery,
    ITrainingSetsQuery setsQuery, ISearchExerciseCatalogQuery exerciseQuery, TimeProvider time)
    : IUseCase<GetUpNextInput, GetUpNextOutput>
{
    /// <summary>The sets-weighted share of a template's muscles that must be rested for it to be ready.</summary>
    public const double ReadyShare = 0.9;

    /// <summary>The longest a muscle can take (60 h, slower recovery +25%) and a margin: older sessions can't matter.</summary>
    private static readonly TimeSpan Lookback = TimeSpan.FromDays(4);

    public async Task<GetUpNextOutput> Execute(GetUpNextInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var preferences = found.Value.Preferences;
        if (!preferences.TrainingScienceModule) return new GetUpNextOutput(null);

        var userId = currentUser.UserId.Value;
        var templates = (await templatesQuery.Fetch(t => t.UserId == userId, ct)).Where(t => t.TemplateExercises.Count > 0).ToList();
        if (templates.Count == 0) return new GetUpNextOutput(null);

        var now = time.GetUtcNow().UtcDateTime;
        var sets = await setsQuery.Fetch(userId, WorkoutKinds.Workout, now - Lookback, ct);
        var ids = templates.SelectMany(t => t.TemplateExercises.Select(e => e.ExerciseId)).Concat(sets.Select(s => s.ExerciseId)).Distinct().ToList();
        var muscles = (await exerciseQuery.Fetch(e => ids.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId), ct))
            .ToDictionary(e => e.Id, e => e.TargetMuscles);
        var restedAt = MuscleRecovery.RestedAt(sets, muscles, preferences.RecoverySpeed);

        var lastDone = (await workoutsQuery.FetchWhen(userId, WorkoutKinds.Workout, ct))
            .GroupBy(w => Key(w.Name))
            .ToDictionary(g => g.Key, g => g.Max(w => w.LoggedAt));

        // A muscle still recovering counts for the part of a normal window it has had.
        var window = MuscleRecovery.BaseHours * MuscleRecovery.SpeedFactor(preferences.RecoverySpeed);
        var scored = templates.Select(t =>
        {
            var weights = Weights(t, muscles);
            var rested = new List<UpNextMuscle>();
            var recovering = new List<UpNextMuscle>();
            double total = 0, score = 0;
            foreach (var (muscle, weight) in weights)
            {
                DateTime? at = restedAt.TryGetValue(muscle, out var r) ? r : null;
                var left = at is { } a ? Math.Max(0, (a - now).TotalHours) : 0;
                total += weight;
                score += weight * Math.Clamp(1 - left / window, 0, 1);
                (left > 0 ? recovering : rested).Add(new UpNextMuscle(muscle, weight, at));
            }
            var share = total > 0 ? score / total : 0;
            return new
            {
                Template = t,
                Share = share,
                LastDone = lastDone.TryGetValue(Key(t.Name), out var d) ? d : (DateTime?)null,
                Rested = rested,
                Recovering = recovering,
            };
        }).ToList();

        int Rank(double share, DateTime? done) => share >= ReadyShare ? (done is null ? 1 : 0) : 2;
        var best = scored
            .OrderBy(x => Rank(x.Share, x.LastDone))
            .ThenByDescending(x => Rank(x.Share, x.LastDone) == 2 ? x.Share : 0)
            .ThenBy(x => x.LastDone ?? DateTime.MinValue)
            .First();

        var ready = best.Share >= ReadyShare;
        return new GetUpNextOutput(new UpNextData(
            best.Template.Id, best.Template.Name, best.Template.TemplateExercises.Count, best.LastDone, ready,
            ready ? null : best.Recovering.Max(m => m.RestedAt),
            [.. best.Rested.OrderByDescending(m => m.Sets)], [.. best.Recovering.OrderByDescending(m => m.Sets)]));
    }

    internal static string Key(string name) => name.Trim().ToLowerInvariant();

    /// <summary>Fractional sets per muscle (tree spelling): every planned set (at least one per exercise) 1 for a main muscle, ½ for a helper.</summary>
    internal static Dictionary<string, double> Weights(WorkoutTemplateData template, IReadOnlyDictionary<Guid, IReadOnlyList<TargetMuscleData>> muscles)
    {
        var weights = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
        foreach (var exercise in template.TemplateExercises)
        {
            if (!muscles.TryGetValue(exercise.ExerciseId, out var targets) || targets.Count == 0) continue;
            var main = MuscleRecovery.MainOf(targets);
            var sets = Math.Max(1, exercise.Sets.Count);
            foreach (var m in targets)
            {
                var name = MuscleTree.Canonical(m.Value) ?? m.Value.Trim();
                if (name.Length == 0) continue;
                weights[name] = weights.GetValueOrDefault(name) + sets * (main.Contains(m) ? 1 : 0.5);
            }
        }
        return weights;
    }
}
