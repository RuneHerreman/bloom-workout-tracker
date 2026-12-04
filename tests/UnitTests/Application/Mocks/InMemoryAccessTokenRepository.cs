using Aornis;
using Bloom.Domain.AccessTokens;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryAccessTokenRepository : IAccessTokenRepository
{
    private readonly Dictionary<AccessTokenId, AccessToken> _store = new();

    public IReadOnlyCollection<AccessToken> All => _store.Values;

    public Task<bool> Exists(AccessTokenId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<AccessToken>> ById(AccessTokenId id)
    {
        _store.TryGetValue(id, out AccessToken? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(AccessToken aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(AccessToken aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<AccessToken>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<AccessToken>>(_store.Values
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .ToList());

    public Task<AccessToken?> BySecretHash(string secretHash, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(t => t.SecretHash == secretHash));
}
