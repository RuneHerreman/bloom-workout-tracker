using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryNutritionGoalRepository : INutritionGoalRepository
{
    private readonly Dictionary<NutritionGoalId, NutritionGoal> _store = new();

    public IReadOnlyCollection<NutritionGoal> All => _store.Values;

    public Task<bool> Exists(NutritionGoalId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<NutritionGoal>> ById(NutritionGoalId id)
    {
        _store.TryGetValue(id, out NutritionGoal? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(NutritionGoal aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(NutritionGoal aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<NutritionGoal?> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(g => g.UserId == userId));

    public Task<IReadOnlyList<NutritionGoal>> ForUsers(IReadOnlyCollection<UserId> userIds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<NutritionGoal>>(_store.Values.Where(g => userIds.Contains(g.UserId)).ToList());
}
