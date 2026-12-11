using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts;

/// <summary>One logged set with its workout and exercise, without the workout's heavy GPX files.</summary>
/// <param name="LoadKg">Bodyweight exercises only: the total load, body weight included.</param>
public sealed record TrainingSetData(
    Guid WorkoutId, DateTime LoggedAt, Guid ExerciseId, ExerciseType Type, SetMarker? Marker,
    int? Reps, int? Rir, WeightData? Weight, DistanceData? Distance, TimeSpan? Duration, decimal? LoadKg = null)
{
    /// <summary>What the set moved, in kg (for a bodyweight exercise its total load). Null without a weight.</summary>
    public decimal? TotalKg => LoadKg ?? Weight?.Kg;
}
