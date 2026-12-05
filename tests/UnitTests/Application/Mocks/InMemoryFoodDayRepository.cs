using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryFoodDayRepository : IFoodDayRepository
{
    private readonly Dictionary<FoodDayId, FoodDay> _store = new();

    public IReadOnlyCollection<FoodDay> All => _store.Values;

    public Task<bool> Exists(FoodDayId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<FoodDay>> ById(FoodDayId id)
    {
        _store.TryGetValue(id, out FoodDay? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(FoodDay aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(FoodDay aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }
    public Task<FoodDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(d => d.UserId == userId && d.Date == date));

    public Task<IReadOnlyList<FoodDay>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<FoodDay>>(_store.Values
            .Where(d => d.UserId == userId && d.Date >= from && d.Date <= to)
            .OrderBy(d => d.Date)
            .ToList());
}
