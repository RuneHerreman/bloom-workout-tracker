using Aornis;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryDailyActivityRepository : IDailyActivityRepository
{
    private readonly Dictionary<DailyActivityId, DailyActivity> _store = new();

    public Task<bool> Exists(DailyActivityId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<DailyActivity>> ById(DailyActivityId id)
    {
        _store.TryGetValue(id, out DailyActivity? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(DailyActivity aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(DailyActivity aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<DailyActivity?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(m => m.UserId == userId && m.Source == source && m.ExternalId == externalId.Trim()));

    public Task<IReadOnlyList<DailyActivity>> BySourceAndExternalIds(UserId userId, HealthDataSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default)
    {
        var keys = externalIds.Select(id => id.Trim()).ToHashSet();
        return Task.FromResult<IReadOnlyList<DailyActivity>>(_store.Values
            .Where(m => m.UserId == userId && m.Source == source && keys.Contains(m.ExternalId))
            .ToList());
    }

    public Task<IReadOnlyList<DailyActivity>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<DailyActivity>>(_store.Values.Where(m => m.UserId == userId && m.Source == source).ToList());

    public Task<IReadOnlyList<DailyActivity>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<DailyActivity>>(_store.Values
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToList());
}
