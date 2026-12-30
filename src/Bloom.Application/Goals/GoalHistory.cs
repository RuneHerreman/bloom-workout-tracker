using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;

namespace Bloom.Application.Goals;

/// <summary>What was measured on a day, in the unit of the goal it is for.</summary>
public readonly record struct GoalPoint(DateOnly Date, double Value);

/// <summary>
/// The logged data goals are measured by, loaded once for all of a user's goals. A day is the UTC date of the workout,
/// as everywhere else.
/// </summary>
public sealed class GoalHistory
{
    /// <summary>How far before a goal its history goes: a year of months for a distance goal, the trend for the others.</summary>
    public const int LookBackDays = 366;

    private const double KmPerMile = 1.609344;
    /// <summary>A 10 km run may read 9.9 km on the watch.</summary>
    private const double DistanceTolerance = 0.99;

    private readonly IReadOnlyList<BodyMeasurement> _body;
    private readonly IReadOnlyList<TrainingSetData> _sets;
    /// <summary>For distance goals only: everyday rides and walks count towards those (#392).</summary>
    private readonly IReadOnlyList<TrainingSetData> _distanceSets;
    private readonly IReadOnlyList<RouteBestEfforts> _efforts;
    private readonly Dictionary<Guid, string> _exerciseNames;
    private readonly TimeZoneInfo _zone;

    private GoalHistory(IReadOnlyList<BodyMeasurement> body, IReadOnlyList<TrainingSetData> sets, IReadOnlyList<TrainingSetData> distanceSets, IReadOnlyList<RouteBestEfforts> efforts, Dictionary<Guid, string> exerciseNames, TimeZoneInfo zone)
    {
        _zone = zone;
        _body = body;
        _sets = sets;
        _distanceSets = distanceSets;
        _efforts = efforts;
        _exerciseNames = exerciseNames;
    }

    /// <summary>Only loads what these targets need, from <see cref="LookBackDays"/> before <paramref name="start"/> on.</summary>
    public static async Task<GoalHistory> Load(
        IUnitOfWork uow, ITrainingSetsQuery setsQuery, User user, IReadOnlyCollection<GoalTarget> targets, DateOnly start, CancellationToken ct)
    {
        var from = start.AddDays(-LookBackDays);
        var zone = LocalDays.ZoneOf(user);
        var fromTime = LocalDays.StartUtc(from, zone);
        var body = targets.Any(t => t.IsBody) ? await uow.Repo<IBodyMeasurementRepository>().ForUser(user.Id, from, ct: ct) : [];
        var sets = targets.Any(t => !t.IsBody && t.Kind != GoalKind.Distance) ? await setsQuery.Fetch(user.Id.Value, WorkoutKinds.Workout, fromTime, ct) : [];
        var distanceSets = targets.Any(t => t.Kind == GoalKind.Distance) ? await setsQuery.Fetch(user.Id.Value, WorkoutKinds.All, fromTime, ct) : [];

        var names = new Dictionary<Guid, string>();
        IReadOnlyList<RouteBestEfforts> efforts = [];
        if (user.Preferences.CardioModule && targets.Where(t => EffortKey(t) is not null).ToList() is { Count: > 0 } timed)
        {
            foreach (var id in timed.Select(t => t.ExerciseId!.Value).Distinct())
                if (await uow.Repo<IExerciseRepository>().ById(id) is { HasValue: true } exercise)
                    names[id.Value] = exercise.Value.Name.Value;
            efforts = [.. (await uow.Repo<IActivityRouteRepository>().BestEffortsOf(user.Id, WorkoutKinds.Workout, ct)).Where(e => e.StartedAt >= fromTime)];
        }
        return new GoalHistory(body, sets, distanceSets, efforts, names, zone);
    }

    /// <summary>Oldest first, one a day: the reading, the day's best, or (for a goal per week or month) the day's total.</summary>
    public IReadOnlyList<GoalPoint> Points(GoalTarget target) => target.Kind switch
    {
        GoalKind.BodyWeight => [.. _body.Select(m => new GoalPoint(m.Date, (double)m.WeightKg))],
        GoalKind.BodyFat => [.. _body.Where(m => m.BodyFatPct is not null).Select(m => new GoalPoint(m.Date, (double)m.BodyFatPct!.Value))],
        GoalKind.Lift => PerDay(Lifts(target), g => g.Max()),
        GoalKind.CardioTime => PerDay(Times(target), g => g.Min()),
        GoalKind.Frequency => PerDay(_sets.Select(s => (s.WorkoutId, s.Day)).Distinct().Select(w => new GoalPoint(w.Day, 1)), g => g.Sum()),
        _ => PerDay(_distanceSets.Where(s => s.Type == ExerciseType.Cardio && s.Distance is not null && (target.ExerciseId is null || s.ExerciseId == target.ExerciseId.Value.Value))
            .Select(s => new GoalPoint(s.Day, Km(s.Distance!))), g => g.Sum()),
    };

    private IEnumerable<GoalPoint> Lifts(GoalTarget target)
    {
        foreach (var s in _sets)
        {
            if (s.ExerciseId != target.ExerciseId!.Value.Value || s.Marker == SetMarker.WarmUp || s.TotalKg is not { } total || s.Reps is not { } reps) continue;
            var kg = (double)total;
            var value = target.Reps is { } needed ? (reps >= needed ? kg : null) : OneRepMax.Estimate(kg, reps, s.Rir);
            if (value is > 0) yield return new GoalPoint(s.Day, Math.Round(value.Value, 2));
        }
    }

    private IEnumerable<GoalPoint> Times(GoalTarget target)
    {
        var km = (double)target.DistanceKm!.Value;
        var exercise = target.ExerciseId!.Value.Value;
        foreach (var s in _sets)
        {
            if (s.ExerciseId != exercise || s.Distance is null || s.Duration is not { } duration || Km(s.Distance) < km * DistanceTolerance) continue;
            // At the average pace of the whole set.
            yield return new GoalPoint(s.Day, Math.Round(duration.TotalSeconds * km / Km(s.Distance)));
        }
        if (EffortKey(target) is not { } key || !_exerciseNames.TryGetValue(exercise, out var name)) yield break;
        foreach (var route in _efforts.Where(r => string.Equals(r.Sport, name, StringComparison.OrdinalIgnoreCase)))
            foreach (var effort in route.Efforts.Where(e => e.Key == key))
                yield return new GoalPoint(LocalDays.Of(route.StartedAt, _zone), Math.Round(effort.DurationS));
    }

    /// <summary>The best effort (from GPX) over the goal's distance, if Bloom looks for one.</summary>
    private static string? EffortKey(GoalTarget t) => t.Kind != GoalKind.CardioTime ? null
        : BestEffortCatalogue.All.FirstOrDefault(d => d.Kind == EffortKind.Distance && Math.Abs(d.Target - (double)t.DistanceKm!.Value * 1000) < 5)?.Key;

    private static IReadOnlyList<GoalPoint> PerDay(IEnumerable<GoalPoint> points, Func<IEnumerable<double>, double> pick) =>
        [.. points.GroupBy(p => p.Date).OrderBy(g => g.Key).Select(g => new GoalPoint(g.Key, pick(g.Select(p => p.Value))))];

    private static double Km(DistanceData d) => (double)d.Value * (d.Unit == DistanceUnit.Miles ? KmPerMile : 1);
}
