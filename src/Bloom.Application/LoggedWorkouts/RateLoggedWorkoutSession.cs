using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="SessionRpe">Foster CR-10, 0-10. Null clears the rating.</param>
public sealed record RateLoggedWorkoutSessionInput(Guid LoggedWorkoutId, int? SessionRpe);

/// <summary>Rates (or clears the rating of) an existing workout without resending the whole log.</summary>
public class RateLoggedWorkoutSession(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<RateLoggedWorkoutSession> logger
) : IUseCase<RateLoggedWorkoutSessionInput>
{
    public async Task Execute(RateLoggedWorkoutSessionInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        logger.LogInformation("Rating LoggedWorkout | Id: {Id} - User: {UserId}", input.LoggedWorkoutId, userId);

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await logRepo.ById(EntityId.New<LoggedWorkoutId>(input.LoggedWorkoutId));

        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.LoggedWorkoutId}");

        if (log.Value.UserId != userId)
            throw new LoggedWorkoutAccessDeniedException($"User {userId} does not own LoggedWorkout {input.LoggedWorkoutId}");

        var rpe = input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null;
        if (!log.Value.RateSession(rpe)) return;

        await logRepo.Save(log.Value);
        await uow.Do(ct);

        logger.LogInformation("LoggedWorkout rated | Id: {Id} - User: {UserId}", input.LoggedWorkoutId, userId);
    }
}
