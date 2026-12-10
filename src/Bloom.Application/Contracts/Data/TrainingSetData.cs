using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace Bloom.Application.Contracts;

/// <summary>
/// One logged set, flattened with its workout and exercise, without the workout's GPX tracks: what the Insights series
/// are computed from.
/// </summary>
public sealed record TrainingSetData(
    Guid WorkoutId,
    DateTime LoggedAt,
    Guid ExerciseId,
    ExerciseType Type,
    SetMarker? Marker,
    int? Reps,
    decimal? Weight,
    WeightUnit? WeightUnit,
    int? Rir,
    decimal? Distance,
    DistanceUnit? DistanceUnit,
    TimeSpan? Duration
);
