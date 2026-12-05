using Aornis;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryHeartMetricsRepository : IHeartMetricsRepository
{
    private readonly Dictionary<HeartMetricsId, HeartMetrics> _store = new();

    public Task<bool> Exists(HeartMetricsId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<HeartMetrics>> ById(HeartMetricsId id)
    {
        _store.TryGetValue(id, out HeartMetrics? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(HeartMetrics aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(HeartMetrics aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<HeartMetrics?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(m => m.UserId == userId && m.Source == source && m.ExternalId == externalId.Trim()));

    public Task<IReadOnlyList<HeartMetrics>> BySourceAndExternalIds(UserId userId, HealthDataSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default)
    {
        var keys = externalIds.Select(id => id.Trim()).ToHashSet();
        return Task.FromResult<IReadOnlyList<HeartMetrics>>(_store.Values
            .Where(m => m.UserId == userId && m.Source == source && keys.Contains(m.ExternalId))
            .ToList());
    }

    public Task<IReadOnlyList<HeartMetrics>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartMetrics>>(_store.Values.Where(m => m.UserId == userId && m.Source == source).ToList());

    public Task<IReadOnlyList<HeartMetrics>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<HeartMetrics>>(_store.Values
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToList());
}
