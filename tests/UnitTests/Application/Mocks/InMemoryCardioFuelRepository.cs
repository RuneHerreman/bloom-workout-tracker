using Aornis;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryCardioFuelRepository : ICardioFuelRepository
{
    private readonly Dictionary<CardioFuelId, CardioFuel> _store = [];

    public Task<bool> Exists(CardioFuelId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<CardioFuel>> ById(CardioFuelId id)
    {
        _store.TryGetValue(id, out CardioFuel? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(CardioFuel aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(CardioFuel aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<CardioFuel>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(f => f.UserId == userId)));
}
