using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioFueling.ValueObjects;

/// <summary>How the race went. The legs are for a triathlon only, and each may be unknown.</summary>
public record RaceResult : ValueObject
{
    private const int MaxSeconds = 172_800;

    public int Seconds { get; init; }
    public int? SwimSeconds { get; init; }
    public int? Transition1Seconds { get; init; }
    public int? BikeSeconds { get; init; }
    public int? Transition2Seconds { get; init; }
    public int? RunSeconds { get; init; }
    /// <summary>1 (bad) to 5 (great); null = not said.</summary>
    public int? Feel { get; init; }
    /// <summary>The logged workout it is, for its splits; null when there is none.</summary>
    public Guid? WorkoutId { get; init; }

    private RaceResult() { }

    public static RaceResult Create(
        int seconds, int? swimSeconds = null, int? transition1Seconds = null, int? bikeSeconds = null, int? transition2Seconds = null,
        int? runSeconds = null, int? feel = null, Guid? workoutId = null)
    {
        var result = new RaceResult
        {
            Seconds = seconds,
            SwimSeconds = swimSeconds,
            Transition1Seconds = transition1Seconds,
            BikeSeconds = bikeSeconds,
            Transition2Seconds = transition2Seconds,
            RunSeconds = runSeconds,
            Feel = feel,
            WorkoutId = workoutId,
        };
        result.Validate();
        return result;
    }

    private void Validate()
    {
        if (Seconds is < 1 or > MaxSeconds) throw new ArgumentException("A result is between 1 second and 48 hours.");
        int?[] legs = [SwimSeconds, Transition1Seconds, BikeSeconds, Transition2Seconds, RunSeconds];
        if (legs.Any(l => l < 0) || legs.Sum(l => (long)(l ?? 0)) > Seconds) throw new ArgumentException("The legs can't take longer than the race.");
        if (Feel is < 1 or > 5) throw new ArgumentException("How it felt is 1 to 5.");
    }
}
