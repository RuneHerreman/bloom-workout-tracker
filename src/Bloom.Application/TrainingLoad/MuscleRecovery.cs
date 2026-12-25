using Bloom.Application.Contracts;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.TrainingLoad;

/// <summary>
/// What one session asked of one muscle.
/// </summary>
/// <param name="FractionalSets">Working sets, 1 each where it's a main muscle of the exercise and ½ where it helps.</param>
/// <param name="HardestRir">The fewest reps in reserve of those sets (a failure set is 0, a set without RIR counts as 2).</param>
/// <param name="LowerBodyCompound">A lower-body compound (squat, leg press, deadlift...) trained it.</param>
public sealed record MuscleWork(double FractionalSets, int HardestRir, bool LowerBodyCompound);

/// <summary>
/// How long a muscle needs after a session, in hours (#299). Pure maths, explained on <c>/methods#recovery</c>:
/// 48 h; a light session (≤ 3 fractional sets, every set RIR ≥ 3) 36 h; +3 h per fractional set over 4 (up to +12) and
/// +12 h near failure (RIR ≤ 1); +6 h after a lower-body compound; never above 60 h. Recovery speed then shifts every window
/// by 25% either way.
/// </summary>
public static class MuscleRecovery
{
    public const double BaseHours = 48;
    public const double LightHours = 36;
    public const double MaxHours = 60;
    public const double LightSets = 3;
    public const int LightRir = 3;
    public const double ManySetsFrom = 4;
    public const double HoursPerExtraSet = 3;
    public const double MaxVolumeHours = 12;
    public const int NearFailureRir = 1;
    public const double NearFailureHours = 12;
    public const double LowerBodyCompoundHours = 6;
    /// <summary>What a set without reps in reserve is taken as: a normal working set, neither light nor near failure.</summary>
    public const int UnknownRir = 2;

    /// <summary>Faster shortens every window by a quarter, Slower lengthens it by a quarter.</summary>
    public static double SpeedFactor(RecoverySpeed speed) => speed switch
    {
        RecoverySpeed.Faster => 0.75,
        RecoverySpeed.Slower => 1.25,
        _ => 1,
    };

    /// <summary>Hours until a muscle is rested after <paramref name="work"/>.</summary>
    public static double Hours(MuscleWork work, RecoverySpeed speed = RecoverySpeed.Normal)
    {
        var hours = work.FractionalSets <= LightSets && work.HardestRir >= LightRir
            ? LightHours
            : BaseHours
              + Math.Min(MaxVolumeHours, Math.Max(0, work.FractionalSets - ManySetsFrom) * HoursPerExtraSet)
              + (work.HardestRir <= NearFailureRir ? NearFailureHours : 0);
        if (work.LowerBodyCompound) hours += LowerBodyCompoundHours;
        return Math.Min(MaxHours, hours) * SpeedFactor(speed);
    }

    /// <summary>
    /// A lower-body compound: its main muscle is in the legs (calves aside) and it works at least two leg muscles,
    /// or the legs in general. A squat is one; a leg extension or a calf raise isn't.
    /// </summary>
    public static bool IsLowerBodyCompound(IReadOnlyList<TargetMuscleData> muscles)
    {
        var legs = muscles.Select(m => MuscleTree.Canonical(m.Value)).OfType<string>()
            .Where(m => MuscleTree.AreaOf(m) == "Legs").Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var main = MainOf(muscles).Select(m => MuscleTree.Canonical(m.Value)).OfType<string>();
        return main.Any(m => MuscleTree.AreaOf(m) == "Legs" && !m.Equals("Calves", StringComparison.OrdinalIgnoreCase))
               && (legs.Count >= 2 || legs.Contains("Legs", StringComparer.OrdinalIgnoreCase));
    }

    /// <summary>
    /// What one session asked of each muscle it trained, keyed by the muscle's tree name. Warm-ups, cardio and
    /// exercises missing from <paramref name="musclesByExercise"/> don't count.
    /// </summary>
    public static IReadOnlyDictionary<string, MuscleWork> SessionWork(
        IEnumerable<TrainingSetData> sessionSets, IReadOnlyDictionary<Guid, IReadOnlyList<TargetMuscleData>> musclesByExercise)
    {
        var sets = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
        var rir = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var compound = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var set in sessionSets)
        {
            if (set.Marker == SetMarker.WarmUp || set.Type == ExerciseType.Cardio) continue;
            if (!musclesByExercise.TryGetValue(set.ExerciseId, out var muscles) || muscles.Count == 0) continue;
            var main = MainOf(muscles);
            var lowerCompound = IsLowerBodyCompound(muscles);
            var setRir = set.Marker == SetMarker.Failure ? 0 : set.Rir ?? UnknownRir;
            foreach (var m in muscles)
            {
                if (MuscleTree.Canonical(m.Value) is not { } name) continue;
                sets[name] = sets.GetValueOrDefault(name) + (main.Contains(m) ? 1 : 0.5);
                rir[name] = Math.Min(rir.GetValueOrDefault(name, int.MaxValue), setRir);
                if (lowerCompound) compound.Add(name);
            }
        }
        return sets.ToDictionary(kv => kv.Key, kv => new MuscleWork(kv.Value, rir[kv.Key], compound.Contains(kv.Key)), StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    /// For #300's Up next: when each muscle is rested again after the sessions in <paramref name="sets"/> (grouped by workout,
    /// timed from its first set), the latest window winning. A muscle also tires its area ("Quads" → "Legs") and an area trained
    /// in general tires every muscle in it, so a template's muscles can be looked up by either name.
    /// </summary>
    public static IReadOnlyDictionary<string, DateTime> RestedAt(
        IEnumerable<TrainingSetData> sets, IReadOnlyDictionary<Guid, IReadOnlyList<TargetMuscleData>> musclesByExercise, RecoverySpeed speed)
    {
        var rested = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        void Mark(string muscle, DateTime at)
        {
            if (!rested.TryGetValue(muscle, out var current) || at > current) rested[muscle] = at;
        }

        foreach (var session in sets.GroupBy(s => s.WorkoutId))
        {
            var start = session.Min(s => s.LoggedAt);
            foreach (var (muscle, work) in SessionWork(session, musclesByExercise))
            {
                var at = start.AddHours(Hours(work, speed));
                Mark(muscle, at);
                Mark(MuscleTree.AreaOf(muscle), at);
                foreach (var inArea in MuscleTree.Areas.FirstOrDefault(a => a.Area.Equals(muscle, StringComparison.OrdinalIgnoreCase)).Muscles ?? [])
                    Mark(inArea, at);
            }
        }
        return rested;
    }

    /// <summary>
    /// What one set counts for in each body area it trains: 1 where a main muscle is, ½ where the exercise only helps
    /// (Pelland et al. 2024, where counting that way matched growth best).
    /// </summary>
    public static IReadOnlyList<(string Area, decimal Sets)> AreaShares(IReadOnlyList<TargetMuscleData> muscles)
    {
        var main = MainOf(muscles).Select(m => MuscleTree.AreaOf(m.Value)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return [.. muscles.Select(m => MuscleTree.AreaOf(m.Value)).Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(area => (area, main.Contains(area) ? 1m : 0.5m))];
    }

    /// <summary>The main muscles; an exercise saved before they were marked (none main) counts its first one as main.</summary>
    public static IReadOnlyList<TargetMuscleData> MainOf(IReadOnlyList<TargetMuscleData> muscles) =>
        muscles.Any(m => m.IsMain) ? muscles.Where(m => m.IsMain).ToList() : muscles.Take(1).ToList();
}
