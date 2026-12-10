using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Domain.Users;

/// <summary>Where an automatic max heart rate came from.</summary>
public enum MaxHrSource
{
    /// <summary>The highest heart rate in the user's activities that a second activity confirms.</summary>
    Activities,
    /// <summary>Estimated from age (Tanaka: 208 − 0.7 × age), while no activity reached higher.</summary>
    Age,
}

/// <summary>One activity's highest heart rate and the day it was recorded.</summary>
public sealed record HeartRatePeak(int MaxHr, DateOnly On);

/// <summary>The figures automatic zones use, and where each came from.</summary>
public sealed record AutomaticHeartRate(int MaxHr, MaxHrSource Source, DateOnly? MaxHrOn, int? RestingHr)
{
    /// <summary>Two activities within this many bpm of each other confirm a peak.</summary>
    public const int ConfirmWithin = 5;
    /// <summary>A peak this far above the age estimate is a sensor glitch, not a heart rate.</summary>
    public const int ImplausibleAboveAge = 25;

    /// <summary>
    /// Picks the figures, like a sports watch does: max heart rate starts at the age estimate and only goes up, to the
    /// highest activity peak that a second activity came within <see cref="ConfirmWithin"/> bpm of (a lone spike from an
    /// optical sensor doesn't count). Resting heart rate is used when known (heart-rate reserve), below the max.
    /// </summary>
    public static AutomaticHeartRate From(IReadOnlyList<HeartRatePeak> peaks, int age, int? restingHr)
    {
        var estimate = (int)Math.Round(208 - 0.7 * age, MidpointRounding.AwayFromZero);
        var plausible = peaks
            .Where(p => p.MaxHr >= HeartRateZones.MinHr && p.MaxHr <= Math.Min(HeartRateZones.MaxHrLimit, estimate + ImplausibleAboveAge))
            .OrderByDescending(p => p.MaxHr).ThenBy(p => p.On)
            .ToList();
        // The highest peak with another activity close below it; the first of the two to reach it is "where it came from".
        var confirmed = plausible.Where((p, i) => plausible.Skip(i + 1).Any(q => p.MaxHr - q.MaxHr <= ConfirmWithin)).FirstOrDefault();

        var (max, source, on) = confirmed is not null && confirmed.MaxHr > estimate
            ? (confirmed.MaxHr, MaxHrSource.Activities, (DateOnly?)confirmed.On)
            : (Math.Clamp(estimate, HeartRateZones.MinHr + 20, HeartRateZones.MaxHrLimit), MaxHrSource.Age, null);
        int? resting = restingHr is { } r && r >= HeartRateZones.MinHr && r < max - 20 ? r : null;
        return new AutomaticHeartRate(max, source, on, resting);
    }

    /// <summary>The zones these figures give.</summary>
    public HeartRateZones Zones() => HeartRateZones.Create(HeartRateZoneMethod.Automatic, MaxHr, RestingHr, null);
}
