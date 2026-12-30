using Aornis;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryActivitySourceConnectionRepository : IActivitySourceConnectionRepository
{
    private readonly Dictionary<ActivitySourceConnectionId, ActivitySourceConnection> _store = new();

    public Task<bool> Exists(ActivitySourceConnectionId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<ActivitySourceConnection>> ById(ActivitySourceConnectionId id) =>
        Task.FromResult(Optional.Of(_store.GetValueOrDefault(id)));

    public Task Save(ActivitySourceConnection aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(ActivitySourceConnection aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<ActivitySourceConnection>> ByUserId(UserId userId, string source, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.UserId == userId && c.Source == source)));

    public Task<Optional<ActivitySourceConnection>> ByExternalAccount(string source, string externalAccountId, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.Source == source && c.ExternalAccountId == externalAccountId)));

    public Task<IReadOnlyList<ActivitySourceConnection>> BySource(string source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivitySourceConnection>>([.. _store.Values.Where(c => c.Source == source)]);

    public Task<IReadOnlyList<ActivitySourceConnection>> All(CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivitySourceConnection>>([.. _store.Values]);

    public Task<IReadOnlyList<ActivitySourceConnection>> OfUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivitySourceConnection>>([.. _store.Values.Where(c => c.UserId == userId)]);
}
