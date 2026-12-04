using Bloom.Application.Contracts.Ports;
using Bloom.Domain.AccessTokens;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.AccessTokens;

public sealed record RevokeAccessTokenInput(Guid TokenId);

/// <summary>Revokes one of the current user's tokens: it is removed and refused from the next request on.</summary>
public class RevokeAccessToken(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<RevokeAccessToken> logger
) : IUseCase<RevokeAccessTokenInput>
{
    public async Task Execute(RevokeAccessTokenInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        var repo = uow.Repo<IAccessTokenRepository>();
        var token = await repo.ById(EntityId.New<AccessTokenId>(input.TokenId));

        // Someone else's token answers like a missing one.
        if (!token.HasValue || token.Value.UserId != userId)
            throw new AccessTokenNotFoundException($"Access token not found | User: {userId.Value} - Token: {input.TokenId}");

        await repo.Remove(token.Value);
        await uow.Do(ct);

        logger.LogInformation("Access token revoked | User: {UserId} - Token: {TokenId}", userId, input.TokenId);
    }
}
