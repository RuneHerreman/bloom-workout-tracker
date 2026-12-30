using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public interface IInboxActivityRepository : IRepository<InboxActivity, InboxActivityId>
{
    /// <summary>The user's activities waiting for a decision, newest first.</summary>
    Task<IReadOnlyList<InboxActivity>> Pending(UserId userId, CancellationToken ct = default);

    Task<int> CountPending(UserId userId, CancellationToken ct = default);

    /// <summary>The ids (at the source) among <paramref name="activityIds"/> that are in the inbox in any state.</summary>
    Task<IReadOnlySet<string>> KnownIds(UserId userId, string source, IEnumerable<string> activityIds, CancellationToken ct = default);

    /// <summary>One of the user's inbox activities, whatever its state.</summary>
    Task<InboxActivity?> ByIdFor(UserId userId, InboxActivityId id, CancellationToken ct = default);

    /// <summary>The user's logged or linked activities of one source whose track still has to be fetched, newest first.</summary>
    Task<IReadOnlyList<InboxActivity>> OwedTracks(UserId userId, string source, int limit, CancellationToken ct = default);

    /// <summary>The user's activities that were logged from the inbox, newest first.</summary>
    Task<IReadOnlyList<InboxActivity>> Accepted(UserId userId, CancellationToken ct = default);

    /// <summary>Everything one source put in the inbox, e.g. to delete it when that app is disconnected.</summary>
    Task<IReadOnlyList<InboxActivity>> BySource(UserId userId, string source, CancellationToken ct = default);
}
