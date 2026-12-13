using Bloom.Domain.Shared;

namespace Bloom.Domain.Users.ValueObjects;

/// <summary>How the zone bounds are derived from the heart-rate figures the user entered.</summary>
public enum HeartRateZoneMethod
{
    /// <summary>Percentages of maximum heart rate.</summary>
    MaxHr,
    /// <summary>Percentages of heart-rate reserve (max minus resting), added to resting HR (Karvonen).</summary>
    HeartRateReserve,
    /// <summary>Percentages of lactate-threshold heart rate.</summary>
    Lthr,
    /// <summary>
    /// Bloom picks the figures from the user's data and keeps them current (<see cref="AutomaticHeartRate"/>): heart-rate
    /// reserve when a resting heart rate is known, percentages of max otherwise.
    /// </summary>
    Automatic,
}

/// <summary>
/// The user's five heart-rate zones. The method and the figures it needs (max HR, resting HR, LTHR) say where the bounds
/// came from; <see cref="UpperBounds"/> are the bounds themselves, in bpm, and are what time in zone is counted with, so
/// they can be edited by hand. Zone 1 runs up to and including the first bound, zone 5 starts above the fourth.
/// </summary>
public record HeartRateZones : ValueObject
{
    public const int ZoneCount = 5;
    public const int MinHr = 30;
    public const int MaxHrLimit = 250;

    /// <summary>Upper edge of zones 1 to 4, as a fraction of max HR, heart-rate reserve or LTHR.</summary>
    private static readonly IReadOnlyDictionary<HeartRateZoneMethod, double[]> Fractions = new Dictionary<HeartRateZoneMethod, double[]>
    {
        [HeartRateZoneMethod.MaxHr] = [0.60, 0.70, 0.80, 0.90],
        [HeartRateZoneMethod.HeartRateReserve] = [0.60, 0.70, 0.80, 0.90],
        [HeartRateZoneMethod.Lthr] = [0.85, 0.90, 0.95, 1.00],
        [HeartRateZoneMethod.Automatic] = [0.60, 0.70, 0.80, 0.90],
    };

    public HeartRateZoneMethod Method { get; init; }
    /// <summary>Needed by the max-HR and reserve methods; kept for LTHR as the ceiling when known.</summary>
    public int? MaxHr { get; init; }
    /// <summary>Needed by the reserve method.</summary>
    public int? RestingHr { get; init; }
    /// <summary>Needed by the LTHR method.</summary>
    public int? Lthr { get; init; }
    /// <summary>The upper bpm of zones 1 to 4 (inclusive), strictly increasing.</summary>
    public int[] UpperBounds { get; init; } = [];

    private HeartRateZones() { }

    /// <summary>
    /// Builds the zones. Without <paramref name="upperBounds"/> they are calculated from the method; with them the
    /// bounds are the user's own (still validated), and the figures only document where they started.
    /// </summary>
    public static HeartRateZones Create(HeartRateZoneMethod method, int? maxHr, int? restingHr, int? lthr, IReadOnlyList<int>? upperBounds = null)
    {
        if (!Enum.IsDefined(method)) throw new ArgumentOutOfRangeException(nameof(method), "Unknown zone method.");
        CheckFigure(maxHr, nameof(maxHr));
        CheckFigure(restingHr, nameof(restingHr));
        CheckFigure(lthr, nameof(lthr));

        switch (method)
        {
            case HeartRateZoneMethod.MaxHr when maxHr is null:
                throw new ArgumentException("The max-HR method needs a max heart rate.", nameof(maxHr));
            case HeartRateZoneMethod.HeartRateReserve when maxHr is null || restingHr is null:
                throw new ArgumentException("The heart-rate-reserve method needs a max and a resting heart rate.", nameof(restingHr));
            case HeartRateZoneMethod.Lthr when lthr is null:
                throw new ArgumentException("The LTHR method needs a lactate-threshold heart rate.", nameof(lthr));
            case HeartRateZoneMethod.Automatic when maxHr is null:
                throw new ArgumentException("Automatic zones need a max heart rate.", nameof(maxHr));
            case HeartRateZoneMethod.Automatic when upperBounds is not null:
                throw new ArgumentException("Automatic zones are calculated; pick a method to set your own.", nameof(upperBounds));
        }
        if (restingHr is { } rest && maxHr is { } max && rest >= max)
            throw new ArgumentException("Resting heart rate is below the max.", nameof(restingHr));

        var bounds = upperBounds is null ? Calculate(method, maxHr, restingHr, lthr) : [.. upperBounds];
        if (bounds.Length != ZoneCount - 1)
            throw new ArgumentException($"Zones need {ZoneCount - 1} upper bounds.", nameof(upperBounds));
        if (bounds[0] < MinHr || bounds[^1] > MaxHrLimit || bounds.Zip(bounds.Skip(1), (a, b) => b <= a).Any(x => x))
            throw new ArgumentException("Zone bounds rise from one zone to the next.", nameof(upperBounds));

        return new HeartRateZones { Method = method, MaxHr = maxHr, RestingHr = restingHr, Lthr = lthr, UpperBounds = bounds };
    }

    /// <summary>The bounds a method gives for these figures (what the profile suggests before the user edits them).</summary>
    public static int[] Calculate(HeartRateZoneMethod method, int? maxHr, int? restingHr, int? lthr)
    {
        var fractions = Fractions[method];
        // Automatic is % of max heart rate, like the watches' default (Garmin, Google): resting heart rate doesn't move it.
        if (method == HeartRateZoneMethod.Automatic) method = HeartRateZoneMethod.MaxHr;
        return method switch
        {
            HeartRateZoneMethod.MaxHr => [.. fractions.Select(f => (int)Math.Round(maxHr!.Value * f, MidpointRounding.AwayFromZero))],
            HeartRateZoneMethod.HeartRateReserve => [.. fractions.Select(f =>
                (int)Math.Round(restingHr!.Value + (maxHr!.Value - restingHr.Value) * f, MidpointRounding.AwayFromZero))],
            _ => [.. fractions.Select(f => (int)Math.Round(lthr!.Value * f, MidpointRounding.AwayFromZero))],
        };
    }

    /// <summary>The zone (0 to 4, zone 1 = 0) a heart rate falls in.</summary>
    public int ZoneOf(double hr)
    {
        for (var i = 0; i < UpperBounds.Length; i++)
            if (hr <= UpperBounds[i]) return i;
        return UpperBounds.Length;
    }

    /// <summary>Identifies the bounds time in zone was counted with; equal fingerprints mean equal results.</summary>
    public string Fingerprint => string.Join('-', UpperBounds);

    /// <summary>Same method, figures and bounds (arrays make the record's own equality compare references).</summary>
    public bool SameAs(HeartRateZones? other) =>
        other is not null && Method == other.Method && MaxHr == other.MaxHr && RestingHr == other.RestingHr
        && Lthr == other.Lthr && UpperBounds.SequenceEqual(other.UpperBounds);

    private static void CheckFigure(int? value, string name)
    {
        if (value is { } v && (v < MinHr || v > MaxHrLimit))
            throw new ArgumentOutOfRangeException(name, $"A heart rate is between {MinHr} and {MaxHrLimit} bpm.");
    }
}
