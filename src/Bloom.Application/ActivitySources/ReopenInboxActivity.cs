using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record ReopenInboxActivityInput(Guid Id);
public sealed record ReopenInboxActivityOutput;

/// <summary>Brings a dismissed inbox activity back, so it waits for a decision again (the Undo after Dismiss).</summary>
public class ReopenInboxActivity(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ReopenInboxActivityInput, ReopenInboxActivityOutput>
{
    public async Task<ReopenInboxActivityOutput> Execute(ReopenInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        try { item.Reopen(); }
        catch (InvalidOperationException ex) { throw new InboxActivityConflictException(ex.Message); }
        await uow.Repo<IInboxActivityRepository>().Save(item);
        await uow.Do(ct);
        return new ReopenInboxActivityOutput();
    }
}
