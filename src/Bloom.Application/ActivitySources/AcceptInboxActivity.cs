using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.ActivitySources;

public sealed record AcceptInboxActivityInput(Guid Id);
public sealed record AcceptInboxActivityOutput(Guid LoggedWorkoutId);

/// <summary>Logs an inbox activity as a workout.</summary>
public class AcceptInboxActivity(IUnitOfWork uow, ICurrentUser currentUser, ActivityInbox inbox)
    : IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput>
{
    public async Task<AcceptInboxActivityOutput> Execute(AcceptInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        var workoutId = await inbox.Accept(uow, item, ct);
        await uow.Do(ct);
        return new AcceptInboxActivityOutput(workoutId);
    }
}
