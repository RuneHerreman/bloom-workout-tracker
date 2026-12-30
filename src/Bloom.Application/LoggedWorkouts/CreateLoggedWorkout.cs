using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.LoggedWorkouts;

public sealed record CreateLoggedWorkoutInput(
    string Name,
    List<LoggedExerciseInput> Exercises,
    string? Note = null,
    DateTime? LoggedAt = null,
    string? ExternalId = null,
    int? SessionRpe = null,
    Guid? ClientId = null,
    Guid? TemplateId = null,
    DateTime? StartedAt = null,
    DateTime? EndedAt = null,
    WorkoutKind Kind = WorkoutKind.Workout
);

public sealed record CreateLoggedWorkoutOutput(Guid LoggedWorkoutId);

public class CreateLoggedWorkout(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<CreateLoggedWorkout> logger,
    WorkoutRouteSync routes
) : IUseCase<CreateLoggedWorkoutInput, CreateLoggedWorkoutOutput>
{
    public async Task<CreateLoggedWorkoutOutput> Execute(CreateLoggedWorkoutInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        logger.LogInformation("Creating LoggedWorkout | User: {UserId}", userId);

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var userExists = await uow.Repo<IUserRepository>().Exists(userId);

        if (!userExists)
            throw new UserNotFoundException($"User not found | Id: {userId}");

        // A retried request (offline outbox replay, lost response) carries the id it was first sent with:
        // answer with the workout that request created instead of logging the session twice.
        if (input.ClientId is { } clientId)
        {
            var existing = await logRepo.ByClientId(userId, clientId, ct);
            if (existing.HasValue)
            {
                logger.LogInformation("LoggedWorkout already created for client id {ClientId} | Id: {LogId} - User: {UserId}", clientId, existing.Value.Id, userId);
                return new CreateLoggedWorkoutOutput(existing.Value.Id.Value);
            }
        }

        var exercises = (await LoggedExerciseBuilder.Load(uow, userId, input.Exercises.Select(e => e.ExerciseId), ct: ct))
            .Build(input.Exercises, input.LoggedAt);

        var log = LoggedWorkout.Create(
            userId,
            input.Name,
            exercises,
            input.Note,
            input.LoggedAt,
            input.ExternalId,
            input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null,
            input.ClientId,
            input.TemplateId,
            input.StartedAt,
            input.EndedAt,
            input.Kind
        );

        await logRepo.Save(log);
        await routes.Sync(uow, log, ct);
        await uow.Do(ct);

        logger.LogInformation("LoggedWorkout created | Id: {LogId} - User: {UserId}", log.Id, userId);

        return new CreateLoggedWorkoutOutput(log.Id.Value);
    }
}
