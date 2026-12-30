using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Domain.Users;

/// <summary>Where an automatic max heart rate came from.</summary>
public enum MaxHrSource
{
    /// <summary>The highest heart rate in the user's activities that a second activity confirms.</summary>
    Activities,
    /// <summary>Estimated from age (Tanaka: 208 − 0.7 × age), while no activity reached higher and all-out ones don't show it's lower.</summary>
    Age,
    /// <summary>The same estimate for a <see cref="AutomaticHeartRate.UnknownAge"/>-year-old: the birth date isn't known.</summary>
    Unknown,
}

/// <summary>One activity's highest heart rate and the day it was recorded.</summary>
/// <param name="SessionRpe">How hard its session was rated (1 to 10); null when it wasn't.</param>
public sealed record HeartRatePeak(int MaxHr, DateOnly On, int? SessionRpe = null);

/// <summary>The figures automatic zones use, and where each came from.</summary>
public sealed record AutomaticHeartRate(int MaxHr, MaxHrSource Source, DateOnly? MaxHrOn, int? RestingHr)
{
    /// <summary>Two activities within this many bpm of each other confirm a peak.</summary>
    public const int ConfirmWithin = 5;
    /// <summary>A peak this far from the age estimate, above or below, is a sensor glitch, not a max heart rate.</summary>
    public const int ImplausibleFromAge = 25;
    /// <summary>A session rated this hard is taken as all-out: a max heart rate that was there would have shown.</summary>
    public const int AllOutRpe = 9;
    /// <summary>This many all-out sessions under the age estimate say that the real max is lower.</summary>
    public const int AllOutSessions = 3;

    /// <summary>The age the estimate uses until there is a birth date.</summary>
    public const int UnknownAge = 30;

    /// <summary>
    /// Picks the figures: max heart rate starts at the age estimate and goes up to the highest activity peak that a second
    /// activity came within <see cref="ConfirmWithin"/> bpm of (a lone spike from an optical sensor doesn't count). It goes
    /// down to that peak only after <see cref="AllOutSessions"/> sessions rated <see cref="AllOutRpe"/> or 10: the estimate is off
    /// by 7 to 10 bpm for many people, but easy runs alone say nothing about a max. Resting heart rate is used when known (heart-rate reserve), below the max.
    /// </summary>
    public static AutomaticHeartRate From(IReadOnlyList<HeartRatePeak> peaks, int? age, int? restingHr)
    {
        var estimate = (int)Math.Round(208 - 0.7 * (age ?? UnknownAge), MidpointRounding.AwayFromZero);
        var plausible = peaks
            .Where(p => p.MaxHr >= HeartRateZones.MinHr && p.MaxHr <= Math.Min(HeartRateZones.MaxHrLimit, estimate + ImplausibleFromAge))
            .OrderByDescending(p => p.MaxHr).ThenBy(p => p.On)
            .ToList();
        // The highest peak with another activity close below it; the first of the two to reach it is "where it came from".
        var confirmed = plausible.Where((p, i) => plausible.Skip(i + 1).Any(q => p.MaxHr - q.MaxHr <= ConfirmWithin)).FirstOrDefault();

        var provenLower = confirmed is not null && confirmed.MaxHr >= estimate - ImplausibleFromAge
            && plausible.Count(p => p.SessionRpe >= AllOutRpe && confirmed.MaxHr - p.MaxHr <= 2 * ConfirmWithin) >= AllOutSessions;

        var (max, source, on) = confirmed is not null && (confirmed.MaxHr > estimate || provenLower)
            ? (confirmed.MaxHr, MaxHrSource.Activities, (DateOnly?)confirmed.On)
            : (Math.Clamp(estimate, HeartRateZones.MinHr + 20, HeartRateZones.MaxHrLimit), age is null ? MaxHrSource.Unknown : MaxHrSource.Age, null);
        int? resting = restingHr is { } r && r >= HeartRateZones.MinHr && r < max - 20 ? r : null;
        return new AutomaticHeartRate(max, source, on, resting);
    }

    /// <summary>The zones these figures give.</summary>
    public HeartRateZones Zones() => HeartRateZones.Create(HeartRateZoneMethod.Automatic, MaxHr, RestingHr, null);
}
