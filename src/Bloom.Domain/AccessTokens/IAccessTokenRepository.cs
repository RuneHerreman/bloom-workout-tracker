using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.AccessTokens;

public interface IAccessTokenRepository : IRepository<AccessToken, AccessTokenId>
{
    /// <summary>The user's tokens, newest first.</summary>
    Task<IReadOnlyList<AccessToken>> ForUser(UserId userId, CancellationToken ct = default);

    Task<AccessToken?> BySecretHash(string secretHash, CancellationToken ct = default);
}
