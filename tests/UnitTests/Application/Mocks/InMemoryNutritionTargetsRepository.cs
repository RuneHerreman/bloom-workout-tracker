using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryNutritionTargetsRepository : INutritionTargetsRepository
{
    private readonly Dictionary<NutritionTargetsId, NutritionTargets> _store = new();

    public IReadOnlyCollection<NutritionTargets> All => _store.Values;

    public Task<bool> Exists(NutritionTargetsId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<NutritionTargets>> ById(NutritionTargetsId id)
    {
        _store.TryGetValue(id, out NutritionTargets? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(NutritionTargets aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(NutritionTargets aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }
    public Task<NutritionTargets?> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(t => t.UserId == userId));
}
