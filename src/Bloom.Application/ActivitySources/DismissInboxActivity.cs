using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record DismissInboxActivityInput(Guid Id);
public sealed record DismissInboxActivityOutput;

/// <summary>Leaves an inbox activity out; it is remembered, so syncing doesn't bring it back.</summary>
public class DismissInboxActivity(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DismissInboxActivityInput, DismissInboxActivityOutput>
{
    public async Task<DismissInboxActivityOutput> Execute(DismissInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        try { item.Dismiss(); }
        catch (InvalidOperationException ex) { throw new InboxActivityConflictException(ex.Message); }
        await uow.Repo<IInboxActivityRepository>().Save(item);
        await uow.Do(ct);
        return new DismissInboxActivityOutput();
    }
}
