using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryExpenditureHistoryRepository(InMemoryFoodDayRepository foodDays) : IExpenditureHistoryRepository
{
    private readonly Dictionary<ExpenditureHistoryId, ExpenditureHistory> _store = new();

    public IReadOnlyCollection<ExpenditureHistory> All => _store.Values;

    public Task<bool> Exists(ExpenditureHistoryId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<ExpenditureHistory>> ById(ExpenditureHistoryId id)
    {
        _store.TryGetValue(id, out ExpenditureHistory? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(ExpenditureHistory aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(ExpenditureHistory aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<ExpenditureHistory?> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(h => h.UserId == userId));

    public Task<IReadOnlyList<UserId>> NeedingCalculation(
        IReadOnlyCollection<UserId> users, DateTime calculatedBefore, int limit, CancellationToken ct = default)
    {
        var due = users
            .Where(u => _store.Values.FirstOrDefault(h => h.UserId == u) is { } h
                ? h.IsStale || h.CalculatedAt is null || h.CalculatedAt < calculatedBefore
                : foodDays.All.Any(d => d.UserId == u))
            .Take(limit)
            .ToList();
        return Task.FromResult<IReadOnlyList<UserId>>(due);
    }
}
