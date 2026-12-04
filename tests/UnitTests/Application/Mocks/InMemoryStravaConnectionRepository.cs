using Aornis;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryStravaConnectionRepository : IStravaConnectionRepository
{
    private readonly Dictionary<StravaConnectionId, StravaConnection> _store = new();

    public Task<bool> Exists(StravaConnectionId id)
        => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<StravaConnection>> ById(StravaConnectionId id)
    {
        _store.TryGetValue(id, out StravaConnection? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(StravaConnection aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(StravaConnection aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<Optional<StravaConnection>> ByUserId(UserId userId, CancellationToken ct = default)
        => Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.UserId == userId)));

    public Task<Optional<StravaConnection>> ByStravaAthleteId(long stravaAthleteId, CancellationToken ct = default)
        => Task.FromResult(Optional.Of(_store.Values.FirstOrDefault(c => c.StravaAthleteId == stravaAthleteId)));
}
