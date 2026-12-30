using Aornis;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryInboxActivityRepository : IInboxActivityRepository
{
    private readonly Dictionary<InboxActivityId, InboxActivity> _store = new();

    public IReadOnlyCollection<InboxActivity> All => _store.Values;

    public Task<bool> Exists(InboxActivityId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<InboxActivity>> ById(InboxActivityId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(InboxActivity aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(InboxActivity aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<InboxActivity>> Pending(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<InboxActivity>>([.. _store.Values.Where(a => a.UserId == userId && a.Status == InboxStatus.Pending).OrderByDescending(a => a.StartedAt)]);

    public Task<int> CountPending(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.Count(a => a.UserId == userId && a.Status == InboxStatus.Pending));

    public Task<IReadOnlySet<string>> KnownIds(UserId userId, string source, IEnumerable<string> activityIds, CancellationToken ct = default)
    {
        var wanted = activityIds.ToHashSet();
        return Task.FromResult<IReadOnlySet<string>>(_store.Values
            .Where(a => a.UserId == userId && a.Source == source && wanted.Contains(a.ActivityId)).Select(a => a.ActivityId).ToHashSet());
    }

    public Task<InboxActivity?> ByIdFor(UserId userId, InboxActivityId id, CancellationToken ct = default) =>
        Task.FromResult(_store.TryGetValue(id, out var a) && a.UserId == userId ? a : null);

    public Task<IReadOnlyList<InboxActivity>> OwedTracks(UserId userId, string source, int limit, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<InboxActivity>>([.. _store.Values.Where(a => a.UserId == userId && a.Source == source && a.TrackPending && a.LoggedWorkoutId != null)
            .OrderByDescending(a => a.StartedAt).Take(limit)]);

    public Task<IReadOnlyList<InboxActivity>> Accepted(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<InboxActivity>>([.. _store.Values.Where(a => a.UserId == userId && a.Status == InboxStatus.Accepted && a.LoggedWorkoutId != null)
            .OrderByDescending(a => a.StartedAt)]);

    public Task<IReadOnlyList<InboxActivity>> BySource(UserId userId, string source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<InboxActivity>>([.. _store.Values.Where(a => a.UserId == userId && a.Source == source)]);
}
