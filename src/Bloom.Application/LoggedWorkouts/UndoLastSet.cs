using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="WorkoutId">The workout to take the last set off; the user's latest workout of <paramref name="Today"/> when left out.</param>
public sealed record UndoLastSetInput(DateOnly Today, Guid? WorkoutId = null);

/// <param name="Exercise">The exercise the set was of, as Bloom calls it.</param>
/// <param name="Reps">What was removed, for the assistant to say.</param>
public sealed record UndoLastSetOutput(Guid WorkoutId, string Exercise, int? Reps, decimal? Weight, string? WeightUnit, int SetsInWorkout);

/// <summary>Takes back the set that was logged last (#287), for when the assistant logged the wrong one.</summary>
public class UndoLastSet(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery exerciseQuery,
    IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> todays,
    WorkoutRouteSync routes
) : IUseCase<UndoLastSetInput, UndoLastSetOutput>
{
    public async Task<UndoLastSetOutput> Execute(UndoLastSetInput input, CancellationToken ct = default)
    {
        var workoutId = input.WorkoutId
            ?? (await todays.Execute(new ListWorkoutSummariesInput(input.Today, input.Today, null, 1), ct)).Workouts.FirstOrDefault()?.Id
            ?? throw new BloomGeneralException("There is no workout of today to take a set off.");

        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await repo.ById(EntityId.New<LoggedWorkoutId>(workoutId));
        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {workoutId}");
        if (log.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutAccessDeniedException($"User {currentUser.UserId} does not own LoggedWorkout {workoutId}");

        if (!log.Value.CanRemoveLastSet)
            throw new BloomGeneralException("That is the only set of the workout; delete the workout instead.");

        var (exerciseId, set) = log.Value.RemoveLastSet();
        await repo.Save(log.Value);
        // A cardio exercise that lost its last set takes its route with it.
        await routes.Sync(uow, log.Value, ct);
        await uow.Do(ct);

        var name = (await exerciseQuery.Fetch(e => e.Id == exerciseId.Value, ct)).FirstOrDefault()?.Name ?? "Unknown exercise";
        return new UndoLastSetOutput(workoutId, name, set.Reps?.Value, set.Weight?.Value, set.Weight?.Unit.ToString(), log.Value.LoggedExercises.Sum(e => e.Sets.Count));
    }
}
