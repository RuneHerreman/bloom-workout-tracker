using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Shared;

namespace Bloom.Domain.Goals.ValueObjects;

public enum GoalKind
{
    /// <summary>A body weight in kg.</summary>
    BodyWeight,
    /// <summary>A body fat percentage.</summary>
    BodyFat,
    /// <summary>A weight in kg on an exercise, for a number of reps or as estimated one rep max.</summary>
    Lift,
    /// <summary>A time in seconds over a distance.</summary>
    CardioTime,
    /// <summary>Sessions a week, kept up for a number of weeks in a row.</summary>
    Frequency,
    /// <summary>Kilometres a month, kept up for a number of months in a row.</summary>
    Distance,
}

/// <summary>What a goal is about and how much of it: "squat 140 kg", "10 km in 50 minutes", "4 sessions a week for 6 weeks".</summary>
public sealed record GoalTarget : ValueObject
{
    public const int MaxReps = 20;
    public const int MaxPeriods = 52;

    public GoalKind Kind { get; private init; }
    /// <summary>In kg, %, seconds, sessions a week or km a month, by <see cref="Kind"/>.</summary>
    public decimal Value { get; private init; }
    /// <summary>Lift and CardioTime need one; Distance may have one (else all cardio counts).</summary>
    public ExerciseId? ExerciseId { get; private init; }
    /// <summary>Lift: how many reps; null = the estimated one rep max.</summary>
    public int? Reps { get; private init; }
    /// <summary>CardioTime: over how far.</summary>
    public decimal? DistanceKm { get; private init; }
    /// <summary>Frequency and Distance: how many weeks or months in a row.</summary>
    public int? Periods { get; private init; }

    private GoalTarget() { }

    public bool IsBody => Kind is GoalKind.BodyWeight or GoalKind.BodyFat;
    public bool IsPeriodic => Kind is GoalKind.Frequency or GoalKind.Distance;

    /// <summary>Only what the kind uses is kept, the rest is dropped.</summary>
    public static GoalTarget Create(
        GoalKind kind, decimal value, ExerciseId? exerciseId = null, int? reps = null, decimal? distanceKm = null, int? periods = null)
    {
        var target = new GoalTarget
        {
            Kind = kind,
            Value = Math.Round(value, 2, MidpointRounding.AwayFromZero),
            ExerciseId = kind is GoalKind.Lift or GoalKind.CardioTime or GoalKind.Distance ? exerciseId : null,
            Reps = kind == GoalKind.Lift ? reps : null,
            DistanceKm = kind == GoalKind.CardioTime && distanceKm is { } km ? Math.Round(km, 3, MidpointRounding.AwayFromZero) : null,
            Periods = kind is GoalKind.Frequency or GoalKind.Distance ? periods ?? 1 : null,
        };
        target.Validate();
        return target;
    }

    private void Validate()
    {
        var (min, max, what) = Kind switch
        {
            GoalKind.BodyWeight => (BodyMeasurement.MinWeightKg, BodyMeasurement.MaxWeightKg, "The weight"),
            GoalKind.BodyFat => (BodyMeasurement.MinBodyFatPct, BodyMeasurement.MaxBodyFatPct, "Body fat"),
            GoalKind.Lift => (0.5m, 1000m, "The weight"),
            GoalKind.CardioTime => (1m, 360000m, "The time in seconds"),
            GoalKind.Frequency => (1m, 14m, "Sessions a week"),
            GoalKind.Distance => (1m, 10000m, "Kilometres a month"),
            _ => throw new ArgumentException("Unknown kind of goal."),
        };
        if (Value < min || Value > max) throw new ArgumentException($"{what} must be between {min:0.#} and {max:0.#}.");
        if (Kind == GoalKind.Frequency && Value != decimal.Truncate(Value)) throw new ArgumentException("Sessions a week must be a whole number.");
        if (Kind is GoalKind.Lift or GoalKind.CardioTime && ExerciseId is null) throw new ArgumentException("Pick an exercise.");
        if (Reps is < 1 or > MaxReps) throw new ArgumentException($"Reps must be between 1 and {MaxReps}.");
        if (Kind == GoalKind.CardioTime && DistanceKm is not (>= 0.1m and <= 1000m)) throw new ArgumentException("The distance must be between 0.1 and 1000 km.");
        if (Periods is < 1 or > MaxPeriods) throw new ArgumentException($"Keep it up for 1 to {MaxPeriods} weeks or months.");
    }
}
