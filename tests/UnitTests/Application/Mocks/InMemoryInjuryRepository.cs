using Aornis;
using Bloom.Domain.Injuries;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryInjuryRepository : IInjuryRepository
{
    private readonly Dictionary<InjuryId, Injury> _store = [];

    public Task<bool> Exists(InjuryId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<Injury>> ById(InjuryId id)
    {
        _store.TryGetValue(id, out Injury? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(Injury aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(Injury aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<Injury>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Injury>>([.. _store.Values.Where(i => i.UserId == userId).OrderByDescending(i => i.StartDate)]);
}
