namespace Bloom.Domain.LoggedWorkouts.Enums;

/// <summary>Whether a log is training or just getting around (#392).</summary>
public enum WorkoutKind
{
    Workout,
    /// <summary>A ride to school, a walk: counts for energy, training load and distance goals, never as a workout.</summary>
    Everyday,
}

/// <summary>
/// Which logs a read wants. Every read of logged workouts names it, so everyday logs can't slip into what counts workouts
/// (tested: <c>LoggedWorkoutReadTests</c>).
/// </summary>
public enum WorkoutKinds
{
    Workout,
    Everyday,
    All,
}

public static class WorkoutKindsExtensions
{
    public static bool Include(this WorkoutKinds kinds, WorkoutKind kind) =>
        kinds.Only() is not { } only || only == kind;

    /// <summary>The one kind asked for; null for all of them.</summary>
    public static WorkoutKind? Only(this WorkoutKinds kinds) => kinds switch
    {
        WorkoutKinds.Workout => WorkoutKind.Workout,
        WorkoutKinds.Everyday => WorkoutKind.Everyday,
        WorkoutKinds.All => null,
        _ => throw new ArgumentOutOfRangeException(nameof(kinds), kinds, "Unknown kind of log."),
    };
}
