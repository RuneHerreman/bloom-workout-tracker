using Aornis;
using Bloom.Domain.Goals;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryGoalRepository : IGoalRepository
{
    private readonly Dictionary<GoalId, Goal> _store = [];

    public Task<bool> Exists(GoalId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<Goal>> ById(GoalId id)
    {
        _store.TryGetValue(id, out Goal? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(Goal aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(Goal aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<Goal>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Goal>>([.. _store.Values.Where(g => g.UserId == userId).OrderBy(g => g.CreatedAt)]);
}
