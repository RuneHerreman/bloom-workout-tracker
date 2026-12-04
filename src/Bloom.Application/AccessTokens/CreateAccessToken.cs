using Bloom.Application.Contracts.Ports;
using Bloom.Domain.AccessTokens;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.AccessTokens;

/// <param name="ExpiresInDays">Days until the token stops working; null for a token that never expires.</param>
public sealed record CreateAccessTokenInput(string Name, IReadOnlyList<string> Scopes, int? ExpiresInDays = null);

/// <param name="Secret">The token itself. Shown this once: only its hash is stored.</param>
public sealed record CreateAccessTokenOutput(AccessTokenData Token, string Secret);

/// <summary>Makes a personal access token for the current user, with the scopes it may use.</summary>
public class CreateAccessToken(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IAccessTokenSecrets secrets,
    ILogger<CreateAccessToken> logger
) : IUseCase<CreateAccessTokenInput, CreateAccessTokenOutput>
{
    public async Task<CreateAccessTokenOutput> Execute(CreateAccessTokenInput input, CancellationToken ct = default)
    {
        if (!AccessToken.IsValidName(input.Name))
            throw new InvalidAccessTokenException($"Give the token a name of at most {AccessToken.MaxNameLength} characters.");
        if (input.ExpiresInDays is { } days && (days < 1 || days > AccessToken.MaxLifetimeDays))
            throw new InvalidAccessTokenException($"A token lives between 1 and {AccessToken.MaxLifetimeDays} days.");
        var scopes = AccessTokenScopeNames.Parse(input.Scopes);

        var userId = currentUser.UserId;
        var secret = secrets.NewSecret();
        var now = DateTime.UtcNow;
        var token = AccessToken.Create(userId, input.Name, secrets.Hash(secret), scopes, now, input.ExpiresInDays);

        await uow.Repo<IAccessTokenRepository>().Save(token);
        await uow.Do(ct);

        logger.LogInformation("Access token created | User: {UserId} - Token: {TokenId} - Scopes: {Scopes}", userId, token.Id.Value, scopes);
        return new CreateAccessTokenOutput(token.ToData(now), secret);
    }
}
