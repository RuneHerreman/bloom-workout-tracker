using Aornis;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryGoogleHealthConnectionRepository : IGoogleHealthConnectionRepository
{
    private readonly Dictionary<GoogleHealthConnectionId, GoogleHealthConnection> _store = new();

    public Task<bool> Exists(GoogleHealthConnectionId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<GoogleHealthConnection>> ById(GoogleHealthConnectionId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(GoogleHealthConnection aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(GoogleHealthConnection aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<GoogleHealthConnection>> ByUserId(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.UserId == userId)));

    public Task<Optional<GoogleHealthConnection>> ByHealthUserId(string healthUserId, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.HealthUserId == healthUserId.Trim())));

    public Task<IReadOnlyList<GoogleHealthConnection>> All(CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<GoogleHealthConnection>>([.. _store.Values]);
}
