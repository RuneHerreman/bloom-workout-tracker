using Bloom.Application.Contracts.Ports;
using Bloom.Domain.AccessTokens;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.AccessTokens;

public sealed record AuthenticateAccessTokenInput(string Secret);

public sealed record AuthenticateAccessTokenOutput(UserId UserId, Guid TokenId, AccessTokenScopes Scopes);

/// <summary>
/// Who a bearer token belongs to and what it may do. An unknown, revoked or expired token is refused
/// (<see cref="UnauthenticatedException"/>); a valid one has its last-used date brought up to date.
/// </summary>
public class AuthenticateAccessToken(IUnitOfWork uow, IAccessTokenSecrets secrets)
    : IUseCase<AuthenticateAccessTokenInput, AuthenticateAccessTokenOutput>
{
    public async Task<AuthenticateAccessTokenOutput> Execute(AuthenticateAccessTokenInput input, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(input.Secret))
            throw new UnauthenticatedException("No access token given.");

        var token = await uow.Repo<IAccessTokenRepository>().BySecretHash(secrets.Hash(input.Secret), ct)
            ?? throw new UnauthenticatedException("Unknown or revoked access token.");

        var now = DateTime.UtcNow;
        if (token.IsExpired(now))
            throw new UnauthenticatedException("Access token has expired.");

        if (token.MarkUsed(now))
            await uow.Do(ct);

        return new AuthenticateAccessTokenOutput(token.UserId, token.Id.Value, token.Scopes);
    }
}
