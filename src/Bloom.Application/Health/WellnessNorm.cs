using System.Globalization;
using Bloom.Domain.Health;

namespace Bloom.Application.Health;

/// <summary>A check-in against the person's own earlier ones (#89). Pure.</summary>
public static class WellnessNorm
{
    public const int WindowDays = 60;
    /// <summary>With fewer earlier check-ins there is no norm to be below.</summary>
    public const int MinCheckIns = 7;

    // "Clearly below": 1.5 SDs, and never less than 3 of the 20 points, so someone who always answers the same isn't
    // flagged for one worse answer. A conservative choice, not a research limit.
    private const double Sds = 1.5;
    private const double MinPoints = 3;

    private static readonly (string Name, Func<WellnessCheckIn, int> Value, bool HighIsBad)[] Items =
    [
        ("fatigue", c => c.Fatigue, true),
        ("sleep quality", c => c.SleepQuality, false),
        ("soreness", c => c.Soreness, true),
        ("stress", c => c.Stress, true),
        ("mood", c => c.Mood, false),
    ];

    /// <returns>Why, when <paramref name="today"/> is clearly below normal; otherwise null.</returns>
    public static string? BelowNormal(WellnessCheckIn today, IReadOnlyCollection<WellnessCheckIn> earlier)
    {
        if (earlier.Count < MinCheckIns) return null;
        var mean = earlier.Average(c => c.Score);
        var sd = Math.Sqrt(earlier.Sum(c => Math.Pow(c.Score - mean, 2)) / (earlier.Count - 1));
        if (today.Score > mean - Math.Max(Sds * sd, MinPoints)) return null;

        // The answers at least a point worse than usual, the worst first. Their drops add up to at least MinPoints, and
        // it takes five items to spread 3 points under 1 each, so fall back on the biggest drop.
        var drops = Items
            .Select(i => (i.Name, Value: i.Value(today), Drop: (earlier.Average(i.Value) - i.Value(today)) * (i.HighIsBad ? -1 : 1)))
            .OrderByDescending(i => i.Drop).ToList();
        var named = drops.Where(i => i.Drop >= 1).DefaultIfEmpty(drops[0]).Take(3);
        return string.Create(CultureInfo.InvariantCulture,
            $"Your check-in is well below your usual ({today.Score} of 25, normally about {Math.Round(mean):0}): {string.Join(", ", named.Select(i => $"{i.Name} {i.Value}/5"))}.");
    }
}
