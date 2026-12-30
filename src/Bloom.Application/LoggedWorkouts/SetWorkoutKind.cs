using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record SetWorkoutKindInput(Guid LoggedWorkoutId, WorkoutKind Kind);

/// <summary>Switches a log between a workout and everyday activity (#392). Everything that counts it is worked out on read, so it follows.</summary>
public class SetWorkoutKind(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetWorkoutKindInput>
{
    public async Task Execute(SetWorkoutKindInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await repo.ById(EntityId.New<LoggedWorkoutId>(input.LoggedWorkoutId));
        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.LoggedWorkoutId}");
        if (log.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutAccessDeniedException($"User {currentUser.UserId} does not own LoggedWorkout {input.LoggedWorkoutId}");

        if (!log.Value.ChangeKind(input.Kind)) return;
        await repo.Save(log.Value);
        await uow.Do(ct);
    }
}
