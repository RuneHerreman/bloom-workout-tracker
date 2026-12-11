using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace Bloom.Domain.LoggedWorkouts;

/// <summary>The weight a set really moved, in kg: what was lifted, plus the body weight a bodyweight exercise moves.</summary>
public static class TotalLoad
{
    public const decimal KgPerLb = 0.45359237m;

    /// <param name="bodyweightShare">The exercise's share of body weight; null when it isn't a bodyweight exercise.</param>
    public static decimal Kg(decimal weight, WeightUnit unit, decimal? bodyweightShare, decimal bodyWeightKg)
    {
        var kg = unit == WeightUnit.Lbs ? weight * KgPerLb : weight;
        // Body weight that dropped since can leave more assistance than there is to lift; that's nothing, not less.
        return Math.Max(0, bodyweightShare is { } share ? share * bodyWeightKg + kg : kg);
    }
}
