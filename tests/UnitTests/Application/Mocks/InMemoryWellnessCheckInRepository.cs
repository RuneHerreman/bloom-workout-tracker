using Aornis;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryWellnessCheckInRepository : IWellnessCheckInRepository
{
    private readonly Dictionary<WellnessCheckInId, WellnessCheckIn> _store = [];

    public Task<bool> Exists(WellnessCheckInId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<WellnessCheckIn>> ById(WellnessCheckInId id)
    {
        _store.TryGetValue(id, out WellnessCheckIn? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(WellnessCheckIn aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(WellnessCheckIn aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<WellnessCheckIn>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<WellnessCheckIn>>(
            [.. _store.Values.Where(c => c.UserId == userId && c.Date >= from && c.Date <= to).OrderBy(c => c.Date)]);
}
