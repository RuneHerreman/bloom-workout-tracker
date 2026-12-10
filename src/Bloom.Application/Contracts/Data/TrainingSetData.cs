using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts;

/// <summary>One logged set with its workout and exercise, without the workout's heavy GPX files.</summary>
public sealed record TrainingSetData(
    Guid WorkoutId, DateTime LoggedAt, Guid ExerciseId, ExerciseType Type, SetMarker? Marker,
    int? Reps, int? Rir, WeightData? Weight, DistanceData? Distance, TimeSpan? Duration);
