using Aornis;
using Bloom.Domain.Reviews;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryYearInReviewDeliveryRepository : IYearInReviewDeliveryRepository
{
    private readonly Dictionary<YearInReviewDeliveryId, YearInReviewDelivery> _store = new();

    public IReadOnlyCollection<YearInReviewDelivery> All => _store.Values;

    public Task<bool> Exists(YearInReviewDeliveryId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<YearInReviewDelivery>> ById(YearInReviewDeliveryId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(YearInReviewDelivery aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(YearInReviewDelivery aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlySet<UserId>> SentTo(int year, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlySet<UserId>>(_store.Values.Where(d => d.Year == year).Select(d => d.UserId).ToHashSet());
}
