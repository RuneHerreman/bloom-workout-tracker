using Bloom.Application.Contracts.Ports;
using Bloom.Domain.AccessTokens;

namespace Bloom.Application.AccessTokens;

public sealed record ListAccessTokensInput;

public sealed record ListAccessTokensOutput(IReadOnlyList<AccessTokenData> Tokens);

/// <summary>The current user's personal access tokens, newest first; expired ones are listed and marked.</summary>
public class ListAccessTokens(IUnitOfWork uow, ICurrentUser currentUser)
    : IUseCase<ListAccessTokensInput, ListAccessTokensOutput>
{
    public async Task<ListAccessTokensOutput> Execute(ListAccessTokensInput input, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var tokens = await uow.Repo<IAccessTokenRepository>().ForUser(currentUser.UserId, ct);
        return new ListAccessTokensOutput(tokens.Select(t => t.ToData(now)).ToList());
    }
}
