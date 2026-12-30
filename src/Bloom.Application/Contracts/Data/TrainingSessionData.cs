using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts;

/// <summary>What training load needs of a logged workout, without its heavy GPX files.</summary>
/// <param name="StrengthSets">Sets that aren't cardio, warm-ups included (they take time too).</param>
/// <param name="AvgHeartRate">The linked recording's average heart rate; null without one.</param>
/// <param name="RecordedSeconds">How long the linked recording ran.</param>
/// <param name="CardioMinutes">The cardio sets' time, as far as it was filled in.</param>
public sealed record TrainingSessionData(Guid WorkoutId, DateTime LoggedAt, int? SessionRpe, int StrengthSets, double CardioMinutes, int UntimedCardioSets, TimeSpan? Length = null,
    WorkoutKind Kind = WorkoutKind.Workout, int? AvgHeartRate = null, int? RecordedSeconds = null);
