using Aornis;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemorySleepSessionRepository : ISleepSessionRepository
{
    private readonly Dictionary<SleepSessionId, SleepSession> _store = new();

    public Task<bool> Exists(SleepSessionId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<SleepSession>> ById(SleepSessionId id)
    {
        _store.TryGetValue(id, out SleepSession? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(SleepSession aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(SleepSession aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<SleepSession?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(m => m.UserId == userId && m.Source == source && m.ExternalId == externalId.Trim()));

    public Task<IReadOnlyList<SleepSession>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<SleepSession>>(_store.Values
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToList());
}
