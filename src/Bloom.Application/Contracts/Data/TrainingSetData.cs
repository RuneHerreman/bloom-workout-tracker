using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts;

/// <summary>One logged set with its workout and exercise, without the workout's heavy GPX files.</summary>
/// <param name="LoadKg">Bodyweight exercises only: the total load, body weight included.</param>
/// <param name="SessionRpe">How hard the whole workout was rated (0 to 10); null when it wasn't.</param>
public sealed record TrainingSetData(
    Guid WorkoutId, DateTime LoggedAt, Guid ExerciseId, ExerciseType Type, SetMarker? Marker,
    int? Reps, int? Rir, WeightData? Weight, DistanceData? Distance, TimeSpan? Duration, decimal? LoadKg = null, DateOnly? LocalDay = null, int? SessionRpe = null)
{
    /// <summary>The day on the person's own clock; the UTC day when the query had no zone for them.</summary>
    public DateOnly Day => LocalDay ?? DateOnly.FromDateTime(LoggedAt);

    /// <summary>What the set moved, in kg (for a bodyweight exercise its total load). Null without a weight.</summary>
    public decimal? TotalKg => LoadKg ?? Weight?.Kg;
}
