using Bloom.Domain.Exercises.Enums;

namespace Bloom.Application.Contracts;

/// <summary>What a workout's energy is worked out from, without its heavy GPX files.</summary>
/// <param name="StrengthSets">Sets that aren't cardio, warm-ups included.</param>
/// <param name="RecordedSeconds">How long the linked device recording ran; null without one.</param>
/// <param name="AvgHeartRate">The recording's average heart rate.</param>
/// <param name="Length">The session's recorded length (start to save); null when it wasn't recorded.</param>
/// <param name="RecordedKcal">The energy the device or app itself reported for the recording (all of it, resting included).</param>
public sealed record EnergyWorkoutData(
    Guid WorkoutId, DateTime LoggedAt, int StrengthSets, IReadOnlyList<EnergyCardioData> Cardio,
    int? RecordedSeconds, int? AvgHeartRate, int? RecordedKcal = null, TimeSpan? Length = null);

/// <summary>One cardio exercise of a workout.</summary>
/// <param name="Discipline">What kind of cardio the exercise says it is; null when it doesn't, and its name decides.</param>
public sealed record EnergyCardioData(string Exercise, double? Seconds, double? DistanceM, double? AvgHeartRate = null, double? ElevationGainM = null,
    CardioDiscipline? Discipline = null);
