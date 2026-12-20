namespace Bloom.Application.Contracts;

/// <summary>What training load needs of a logged workout, without its heavy GPX files.</summary>
/// <param name="StrengthSets">Sets that aren't cardio, warm-ups included (they take time too).</param>
/// <param name="CardioMinutes">The cardio sets' time, as far as it was filled in.</param>
public sealed record TrainingSessionData(Guid WorkoutId, DateTime LoggedAt, int? SessionRpe, int StrengthSets, double CardioMinutes, int UntimedCardioSets, TimeSpan? Length = null);
