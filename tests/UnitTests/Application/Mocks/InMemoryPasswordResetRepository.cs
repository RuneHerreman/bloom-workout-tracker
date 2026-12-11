using Aornis;
using Bloom.Domain.PasswordResets;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryPasswordResetRepository : IPasswordResetRepository
{
    private readonly Dictionary<PasswordResetId, PasswordReset> _store = new();

    public IReadOnlyCollection<PasswordReset> All => _store.Values;

    public Task<bool> Exists(PasswordResetId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<PasswordReset>> ById(PasswordResetId id)
    {
        _store.TryGetValue(id, out PasswordReset? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(PasswordReset aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(PasswordReset aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<PasswordReset?> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(r => r.UserId == userId));

    public Task<PasswordReset?> BySecretHash(string secretHash, CancellationToken ct = default) =>
        Task.FromResult(_store.Values.FirstOrDefault(t => t.SecretHash == secretHash));
}
