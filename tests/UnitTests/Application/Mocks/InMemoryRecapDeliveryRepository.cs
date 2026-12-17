using Aornis;
using Bloom.Domain.Reviews;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryRecapDeliveryRepository : IRecapDeliveryRepository
{
    private readonly Dictionary<RecapDeliveryId, RecapDelivery> _store = new();

    public Task<bool> Exists(RecapDeliveryId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<RecapDelivery>> ById(RecapDeliveryId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(RecapDelivery aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(RecapDelivery aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlySet<UserId>> SentTo(RecapKind kind, DateOnly periodStart, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlySet<UserId>>(
            _store.Values.Where(d => d.Kind == kind && d.PeriodStart == periodStart).Select(d => d.UserId).ToHashSet());
}
