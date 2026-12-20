using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.LoggedWorkouts;

public sealed record UpdateLoggedWorkoutInput(
    Guid LoggedWorkoutId,
    string Name,
    DateTime LoggedAt,
    List<LoggedExerciseInput> Exercises,
    string? Note = null,
    int? SessionRpe = null,
    int? SessionMinutes = null
);

public sealed record UpdateLoggedWorkoutOutput(Guid LoggedWorkoutId);

public class UpdateLoggedWorkout(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<UpdateLoggedWorkout> logger,
    WorkoutRouteSync routes
) : IUseCase<UpdateLoggedWorkoutInput, UpdateLoggedWorkoutOutput>
{
    public async Task<UpdateLoggedWorkoutOutput> Execute(UpdateLoggedWorkoutInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        logger.LogInformation("Updating LoggedWorkout | Id: {Id} - User: {UserId}", input.LoggedWorkoutId, userId);

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await logRepo.ById(EntityId.New<LoggedWorkoutId>(input.LoggedWorkoutId));

        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.LoggedWorkoutId}");

        if (log.Value.UserId != userId)
            throw new LoggedWorkoutAccessDeniedException($"User {userId} does not own LoggedWorkout {input.LoggedWorkoutId}");

        var exercises = (await LoggedExerciseBuilder.Load(uow, userId, input.Exercises.Select(e => e.ExerciseId), ct: ct))
            .Build(input.Exercises, input.LoggedAt);
        log.Value.Update(input.Name, input.Note, input.LoggedAt, exercises,
            input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null,
            input.SessionMinutes);

        await logRepo.Save(log.Value);
        await routes.Sync(uow, log.Value, ct);
        await uow.Do(ct);

        logger.LogInformation("LoggedWorkout updated | Id: {Id} - User: {UserId}", log.Value.Id, userId);

        return new UpdateLoggedWorkoutOutput(log.Value.Id.Value);
    }
}
