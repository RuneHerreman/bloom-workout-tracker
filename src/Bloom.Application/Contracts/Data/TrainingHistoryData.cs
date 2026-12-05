namespace Bloom.Application.Contracts;

/// <summary>A user's logged workouts up to a point, newest first, plus what the summaries need to read them.</summary>
/// <param name="Exercises">The exercises the workouts refer to (catalog or the user's own).</param>
/// <param name="WeeklyActiveDaysGoal">Workout days per week the user aims for; 0 means no goal.</param>
public sealed record TrainingHistoryData(
    IReadOnlyList<LoggedWorkoutData> Workouts,
    IReadOnlyList<ExerciseData> Exercises,
    int WeeklyActiveDaysGoal
);
