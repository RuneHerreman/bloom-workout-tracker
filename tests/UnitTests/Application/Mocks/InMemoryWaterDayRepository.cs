using Aornis;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryWaterDayRepository : IWaterDayRepository
{
    private readonly Dictionary<WaterDayId, WaterDay> _store = new();

    public Task<bool> Exists(WaterDayId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<WaterDay>> ById(WaterDayId id)
    {
        _store.TryGetValue(id, out WaterDay? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(WaterDay aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(WaterDay aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<WaterDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(d => d.UserId == userId && d.Date == date));
}
