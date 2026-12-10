using System.Linq.Expressions;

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

public interface IFindLoggedWorkoutsQuery
{
    Task<IReadOnlyList<LoggedWorkoutData>> Fetch(
        Expression<Func<LoggedWorkoutData, bool>> filter,
        CancellationToken ct = default
    );
}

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
    Task<TrainingHistoryData> Fetch(Guid userId, DateTime before, CancellationToken ct = default);
}

public interface ITrainingSetsQuery
{
    /// <summary>Every set the user logged, warm-ups included, oldest workout first. Leaves the GPX tracks in the database.</summary>
    Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, CancellationToken ct = default);
}
