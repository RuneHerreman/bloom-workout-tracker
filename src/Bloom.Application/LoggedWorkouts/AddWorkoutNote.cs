using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record AddWorkoutNoteInput(Guid LoggedWorkoutId, string Note);

/// <param name="Note">The workout's whole note as it is now.</param>
public sealed record AddWorkoutNoteOutput(string Note);

/// <summary>Adds a line to a workout's note; what was there stays.</summary>
public class AddWorkoutNote(IUnitOfWork uow, ICurrentUser currentUser)
    : IUseCase<AddWorkoutNoteInput, AddWorkoutNoteOutput>
{
    public const int MaxNoteLength = 2000;

    public async Task<AddWorkoutNoteOutput> Execute(AddWorkoutNoteInput input, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(input.Note))
            throw new BloomGeneralException("The note is empty.");

        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await repo.ById(EntityId.New<LoggedWorkoutId>(input.LoggedWorkoutId));
        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {input.LoggedWorkoutId}");
        if (log.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutAccessDeniedException($"User {currentUser.UserId} does not own LoggedWorkout {input.LoggedWorkoutId}");

        log.Value.AppendNote(input.Note);
        if (log.Value.Note!.Length > MaxNoteLength)
            throw new BloomGeneralException($"The workout's note would pass {MaxNoteLength} characters.");

        await repo.Save(log.Value);
        await uow.Do(ct);

        return new AddWorkoutNoteOutput(log.Value.Note);
    }
}
