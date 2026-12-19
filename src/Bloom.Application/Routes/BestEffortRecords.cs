using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

/// <param name="Key">"400m", "1k", "1mi", "3k", "2mi", "5k", "10k", "half", "marathon", "power-5m", "power-20m", "power-60m", "speed-5m", "speed-20m" or "speed-60m".</param>
/// <param name="Kind">"Distance" (fastest time over the distance), "Power" (highest average power over the duration) or "Speed" (highest average speed).</param>
/// <param name="DistanceM">Metres covered.</param>
/// <param name="DurationS">Seconds it took.</param>
/// <param name="StartDistanceM">Metres from the start of the activity where the effort begins.</param>
/// <param name="StartTimeS">Seconds from the start of the activity where the effort begins.</param>
/// <param name="StartIndex">The stream sample just before the effort starts; use it with <paramref name="EndIndex"/> to highlight the effort on the charts and map.</param>
/// <param name="EndIndex">The stream sample just after the effort ends.</param>
/// <param name="AvgPowerW">Only for power efforts.</param>
/// <param name="IsPr">It beat every earlier effort of its kind when it was set. The very first one is the baseline, not a PR.</param>
/// <param name="IsRecord">It is the user's best of its kind today.</param>
public sealed record BestEffortData(
    string Key,
    string Label,
    string Kind,
    double DistanceM,
    double DurationS,
    double StartDistanceM,
    double StartTimeS,
    int StartIndex,
    int EndIndex,
    double AvgSpeedMps,
    int? AvgPowerW,
    bool IsPr,
    bool IsRecord);

/// <param name="ExerciseOrder">Which exercise of the workout the route belongs to (a workout can have one per exercise).</param>
public sealed record BestEffortEntryData(Guid WorkoutId, DateTime StartedAt, string Sport, BestEffortData Effort, int ExerciseOrder);

/// <summary>
/// Works out which best efforts were PRs by walking a user's efforts in time order. PR flags are derived on read, never stored:
/// they stay right when routes are rebuilt in any order, when an activity is deleted and when the algorithm changes.
/// </summary>
public static class BestEffortRecords
{
    /// <summary>Every key's efforts oldest first (ties by workout id), each flagged. <paramref name="routes"/> need not be sorted.</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<BestEffortEntryData>> Flag(IEnumerable<RouteBestEfforts> routes)
    {
        var byKey = new Dictionary<string, List<(RouteBestEfforts Route, BestEffort Effort)>>();
        foreach (var route in routes.OrderBy(r => r.StartedAt).ThenBy(r => r.WorkoutId).ThenBy(r => r.ExerciseOrder))
            foreach (var effort in route.Efforts)
            {
                if (BestEffortCatalogue.Find(effort.Key) is null) continue;
                if (!byKey.TryGetValue(effort.Key, out var list)) byKey[effort.Key] = list = [];
                list.Add((route, effort));
            }

        var result = new Dictionary<string, IReadOnlyList<BestEffortEntryData>>();
        foreach (var (key, list) in byKey)
        {
            var def = BestEffortCatalogue.Find(key)!;
            var prs = new bool[list.Count];
            var best = 0;
            for (var i = 1; i < list.Count; i++)
                if (BestEffortCatalogue.IsBetter(def.Kind, list[i].Effort, list[best].Effort)) { prs[i] = true; best = i; }

            result[key] = [.. list.Select((x, i) => new BestEffortEntryData(
                x.Route.WorkoutId, x.Route.StartedAt, x.Route.Sport, Data(def, x.Effort, prs[i], i == best), x.Route.ExerciseOrder))];
        }
        return result;
    }

    private static BestEffortData Data(EffortDefinition def, BestEffort e, bool isPr, bool isRecord) => new(
        e.Key, def.Label, def.Kind.ToString(), e.DistanceM, e.DurationS, e.StartDistanceM, e.StartTimeS, e.StartIndex, e.EndIndex,
        e.AvgSpeedMps, e.AvgPowerW, isPr, isRecord);
}
