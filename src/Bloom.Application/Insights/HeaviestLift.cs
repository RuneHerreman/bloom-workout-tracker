using Bloom.Application.Contracts;

namespace Bloom.Application.Insights;

/// <summary>
/// The most an exercise was done with, for weight records. A bodyweight exercise's total goes up on a day the scale does, so a
/// record also needs more on the belt (or less assistance) than ever before: weighing more alone isn't one. For every other
/// exercise the two are the same. Same rule as <c>beatsHeaviest</c> in the frontend's bodyweight.ts.
/// </summary>
/// <param name="TotalKg">The heaviest total load.</param>
/// <param name="LoggedKg">The most weight logged: what was added to the body weight on a bodyweight exercise.</param>
public readonly record struct HeaviestLift(decimal TotalKg, decimal LoggedKg)
{
    public static HeaviestLift Of(IEnumerable<LoggedSetData> sets) => Of(sets, s => s.TotalKg ?? 0, s => s.Weight);

    public static HeaviestLift Of(IEnumerable<TrainingSetData> sets) => Of(sets, s => s.TotalKg ?? 0, s => s.Weight);

    private static HeaviestLift Of<T>(IEnumerable<T> sets, Func<T, decimal> total, Func<T, WeightData?> logged) =>
        sets.Select(s => new HeaviestLift(total(s), logged(s)?.Kg ?? 0)).Aggregate((a, b) => a.And(b));

    public bool Beats(HeaviestLift before) => TotalKg > before.TotalKg && LoggedKg > before.LoggedKg;

    /// <summary>The best of both, each on its own.</summary>
    public HeaviestLift And(HeaviestLift other) => new(Math.Max(TotalKg, other.TotalKg), Math.Max(LoggedKg, other.LoggedKg));
}
