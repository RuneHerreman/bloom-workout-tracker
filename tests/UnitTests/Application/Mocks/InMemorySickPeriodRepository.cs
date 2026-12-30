using Aornis;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemorySickPeriodRepository : ISickPeriodRepository
{
    private readonly Dictionary<SickPeriodId, SickPeriod> _store = [];

    public Task<bool> Exists(SickPeriodId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<SickPeriod>> ById(SickPeriodId id)
    {
        _store.TryGetValue(id, out SickPeriod? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(SickPeriod aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(SickPeriod aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<SickPeriod>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<SickPeriod>>([.. _store.Values.Where(p => p.UserId == userId).OrderByDescending(p => p.StartDate)]);
}
