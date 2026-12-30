using System.Linq.Expressions;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.Contracts.Ports;

public interface ISearchExerciseCatalogQuery
{
    Task<IReadOnlyList<ExerciseData>> Fetch(
        Expression<Func<ExerciseData, bool>> filter,
        CancellationToken ct = default
    );
}

public interface IFindWorkoutTemplatesQuery
{
    Task<IReadOnlyList<WorkoutTemplateData>> Fetch(
        Expression<Func<WorkoutTemplateData, bool>> filter,
        CancellationToken ct = default
    );
}

/// <summary>Reads of logged workouts, here and below, name the <see cref="WorkoutKinds"/> they want: everyday logs only come along when asked for.</summary>
public interface IFindLoggedWorkoutsQuery
{
    /// <summary>Without the GPS files (megabytes each): <see cref="LoggedExerciseData.HasTrack"/> says which have one.</summary>
    Task<IReadOnlyList<LoggedWorkoutData>> Fetch(
        WorkoutKinds kinds,
        Expression<Func<LoggedWorkoutData, bool>> filter,
        CancellationToken ct = default
    );

    /// <summary>The same, GPS files included: for a single workout or a backup.</summary>
    Task<IReadOnlyList<LoggedWorkoutData>> FetchWithTracks(
        WorkoutKinds kinds,
        Expression<Func<LoggedWorkoutData, bool>> filter,
        CancellationToken ct = default
    );

    /// <summary>
    /// Only each workout's name and time, newest first: for "when was this template last done" over all of
    /// someone's history without reading their exercises and sets.
    /// </summary>
    Task<IReadOnlyList<WorkoutWhenData>> FetchWhen(Guid userId, WorkoutKinds kinds, CancellationToken ct = default);
}

/// <summary>A logged workout's name and when it was done.</summary>
public sealed record WorkoutWhenData(string Name, DateTime LoggedAt);

public interface IFindUsersQuery
{
    Task<IReadOnlyList<UserData>> Fetch(
        Expression<Func<UserData, bool>> filter,
        CancellationToken ct = default
    );
}

public interface ITrainingHistoryQuery
{
    /// <summary>
    /// Everything training-related the user logged before <paramref name="before"/> (exclusive), with the
    /// exercises those workouts use and the weekly workout-days goal. Period summaries compare against it.
    /// </summary>
    Task<TrainingHistoryData> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default);
}

public interface ITrainingDaysQuery
{
    /// <summary>The days, on the clock of <paramref name="zone"/>, with a logged workout, from <paramref name="from"/> through <paramref name="to"/>.</summary>
    Task<IReadOnlySet<DateOnly>> Fetch(Guid userId, WorkoutKinds kinds, DateOnly from, DateOnly to, TimeZoneInfo zone, CancellationToken ct = default);
}

public interface IEnergyWorkoutsQuery
{
    /// <summary>The workouts logged from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive).</summary>
    Task<IReadOnlyList<EnergyWorkoutData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default);
}

public interface ITrainingSessionsQuery
{
    /// <summary>Every session the user logged before <paramref name="before"/> (exclusive), oldest first.</summary>
    Task<IReadOnlyList<TrainingSessionData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default);
}

public interface ITrainingSetsQuery
{
    /// <summary>Every set the user logged from <paramref name="from"/> (inclusive; null: all time) on, warm-ups included, oldest first.</summary>
    Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime? from, CancellationToken ct = default);
}
