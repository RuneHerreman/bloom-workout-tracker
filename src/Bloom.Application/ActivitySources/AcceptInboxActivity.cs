using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.ActivitySources;

public sealed record AcceptInboxActivityInput(Guid Id, WorkoutKind Kind = WorkoutKind.Workout);
public sealed record AcceptInboxActivityOutput(Guid LoggedWorkoutId);

/// <summary>Logs an inbox activity as a workout, or as everyday activity.</summary>
public class AcceptInboxActivity(IUnitOfWork uow, ICurrentUser currentUser, ActivityInbox inbox)
    : IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput>
{
    public async Task<AcceptInboxActivityOutput> Execute(AcceptInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        var workoutId = await inbox.Accept(uow, item, input.Kind, ct);
        await uow.Do(ct);
        return new AcceptInboxActivityOutput(workoutId);
    }
}
