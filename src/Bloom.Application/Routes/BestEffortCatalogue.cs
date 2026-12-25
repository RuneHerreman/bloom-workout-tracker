using System.Text.RegularExpressions;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

public enum EffortKind
{
    /// <summary>Fastest time over a distance: lower is better.</summary>
    Distance,
    /// <summary>Highest average power over a duration: higher is better.</summary>
    Power,
    /// <summary>Highest average speed over a duration (for rides without a power meter): higher is better.</summary>
    Speed,
}

public enum EffortSport { None, Running, Cycling }

/// <param name="Target">Metres for a <see cref="EffortKind.Distance"/> effort, seconds for the others.</param>
public sealed record EffortDefinition(string Key, string Label, EffortKind Kind, double Target, EffortSport Sport);

/// <summary>Which efforts Bloom looks for, what they are called and which of two is better. The order is the order they're shown in.</summary>
public static partial class BestEffortCatalogue
{
    public static readonly IReadOnlyList<EffortDefinition> All =
    [
        new("400m", "400 m", EffortKind.Distance, 400, EffortSport.Running),
        new("1k", "1 km", EffortKind.Distance, 1000, EffortSport.Running),
        new("1mi", "1 mile", EffortKind.Distance, 1609.344, EffortSport.Running),
        new("3k", "3 km", EffortKind.Distance, 3000, EffortSport.Running),
        new("2mi", "2 mile", EffortKind.Distance, 3218.688, EffortSport.Running),
        new("5k", "5 km", EffortKind.Distance, 5000, EffortSport.Running),
        new("10k", "10 km", EffortKind.Distance, 10000, EffortSport.Running),
        new("half", "Half marathon", EffortKind.Distance, 21097.5, EffortSport.Running),
        new("marathon", "Marathon", EffortKind.Distance, 42195, EffortSport.Running),
        new("power-5m", "5 min power", EffortKind.Power, 5 * 60, EffortSport.Cycling),
        new("power-20m", "20 min power", EffortKind.Power, 20 * 60, EffortSport.Cycling),
        new("power-60m", "60 min power", EffortKind.Power, 60 * 60, EffortSport.Cycling),
        new("speed-5m", "5 min speed", EffortKind.Speed, 5 * 60, EffortSport.Cycling),
        new("speed-20m", "20 min speed", EffortKind.Speed, 20 * 60, EffortSport.Cycling),
        new("speed-60m", "60 min speed", EffortKind.Speed, 60 * 60, EffortSport.Cycling),
    ];

    public static EffortDefinition? Find(string key) => All.FirstOrDefault(d => d.Key == key);

    /// <summary>Whether <paramref name="candidate"/> beats <paramref name="incumbent"/> (strictly: a tie is not better).</summary>
    public static bool IsBetter(EffortKind kind, BestEffort candidate, BestEffort incumbent) => kind switch
    {
        EffortKind.Distance => candidate.DurationS < incumbent.DurationS,
        EffortKind.Power => (candidate.AvgPowerW ?? 0) > (incumbent.AvgPowerW ?? 0),
        _ => candidate.AvgSpeedMps > incumbent.AvgSpeedMps,
    };

    /// <summary>
    /// Running or cycling: what the exercise says it is, so an "Interval Run" and a "Duurloop" both count. Only an exercise that
    /// doesn't say (made before that existed) goes by its name ("Outdoor Run", "Road Cycling", "E-Bike Ride", ...).
    /// </summary>
    public static EffortSport SportOf(string sport, CardioDiscipline? discipline = null)
    {
        if (discipline is { } d)
            return d switch
            {
                CardioDiscipline.Run => EffortSport.Running,
                CardioDiscipline.Ride => EffortSport.Cycling,
                _ => EffortSport.None,
            };
        if (RunningName().IsMatch(sport)) return EffortSport.Running;
        if (CyclingName().IsMatch(sport)) return EffortSport.Cycling;
        return EffortSport.None;
    }

    [GeneratedRegex(@"\b(run|running|jog|jogging)\b", RegexOptions.IgnoreCase)]
    private static partial Regex RunningName();

    [GeneratedRegex(@"cycl|\bbik(e|ing)\b|\bride\b|\briding\b", RegexOptions.IgnoreCase)]
    private static partial Regex CyclingName();
}
