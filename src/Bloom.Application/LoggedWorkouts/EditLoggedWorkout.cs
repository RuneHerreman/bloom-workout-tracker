using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="Name">The new name; null keeps it.</param>
/// <param name="Note">The new note, replacing the old; null keeps it, empty clears it.</param>
/// <param name="LoggedAt">When it was really done; null keeps it.</param>
/// <param name="SessionRpe">How hard it felt, 0-10; null keeps it.</param>
/// <param name="Kind">Workout or everyday; null keeps it.</param>
public sealed record EditLoggedWorkoutInput(Guid LoggedWorkoutId, string? Name = null, string? Note = null, DateTime? LoggedAt = null, int? SessionRpe = null, WorkoutKind? Kind = null);

public sealed record EditLoggedWorkoutOutput(Guid LoggedWorkoutId, string Name, string? Note, DateTime LoggedAt, int? SessionRpe, WorkoutKind Kind);

/// <summary>Fixes what is written on a logged workout (#287) without resending its exercises.</summary>
public class EditLoggedWorkout(IUnitOfWork uow, ICurrentUser currentUser, WorkoutRouteSync routes) : IUseCase<EditLoggedWorkoutInput, EditLoggedWorkoutOutput>
{
    public const int MaxNameLength = 200;
    public const int MaxNoteLength = 2000;

    public async Task<EditLoggedWorkoutOutput> Execute(EditLoggedWorkoutInput input, CancellationToken ct = default)
    {
        if (input.Name is { } name && name.Trim().Length > MaxNameLength) throw new BloomGeneralException($"A name is at most {MaxNameLength} characters.");
        if (input.Note is { Length: > MaxNoteLength }) throw new BloomGeneralException($"A note is at most {MaxNoteLength} characters.");
        if (input.SessionRpe is < 0 or > 10) throw new BloomGeneralException("Session RPE is 0 to 10.");

        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await repo.ById(EntityId.New<LoggedWorkoutId>(input.LoggedWorkoutId));
        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.LoggedWorkoutId}");
        if (log.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutAccessDeniedException($"User {currentUser.UserId} does not own LoggedWorkout {input.LoggedWorkoutId}");

        var edited = log.Value.Edit(input.Name, input.Note, input.LoggedAt);
        var rated = input.SessionRpe is { } rpe && log.Value.RateSession(SessionRpe.Create(rpe));
        var switched = input.Kind is { } kind && log.Value.ChangeKind(kind);
        if (edited || rated || switched)
        {
            await repo.Save(log.Value);
            // A route is dated by its workout: moving the workout moves its route.
            await routes.Sync(uow, log.Value, ct);
            await uow.Do(ct);
        }

        var l = log.Value;
        return new EditLoggedWorkoutOutput(input.LoggedWorkoutId, l.Name, l.Note, l.LoggedAt, l.SessionRpe?.Value, l.Kind);
    }
}
