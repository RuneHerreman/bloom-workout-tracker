using Aornis;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryPublishedWorkoutRepository : IPublishedWorkoutRepository
{
    private readonly Dictionary<PublishedWorkoutId, PublishedWorkout> _store = [];

    public IReadOnlyCollection<PublishedWorkout> All => _store.Values;

    public Task<bool> Exists(PublishedWorkoutId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<PublishedWorkout>> ById(PublishedWorkoutId id)
    {
        _store.TryGetValue(id, out var entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(PublishedWorkout aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(PublishedWorkout aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<PublishedWorkout>> OfUser(UserId userId, string source, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<PublishedWorkout>>([.. _store.Values.Where(p => p.UserId == userId && p.Source == source)]);
}
