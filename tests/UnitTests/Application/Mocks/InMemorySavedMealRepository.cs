using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemorySavedMealRepository : ISavedMealRepository
{
    private readonly Dictionary<SavedMealId, SavedMeal> _store = new();

    public IReadOnlyCollection<SavedMeal> All => _store.Values;

    public Task<bool> Exists(SavedMealId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<SavedMeal>> ById(SavedMealId id)
    {
        _store.TryGetValue(id, out SavedMeal? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(SavedMeal aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(SavedMeal aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<SavedMeal>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<SavedMeal>>(_store.Values.Where(m => m.UserId == userId).OrderBy(m => m.Name).ToList());
}
