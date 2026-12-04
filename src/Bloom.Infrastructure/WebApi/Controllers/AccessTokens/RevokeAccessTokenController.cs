using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.AccessTokens;

public sealed record RevokeAccessTokenRequest(
    [FromRoute] Guid TokenId,
    [FromServices] IUseCase<RevokeAccessTokenInput> UseCase
);

public static class RevokeAccessTokenController
{
    public static async Task<NoContent> Invoke([AsParameters] RevokeAccessTokenRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new RevokeAccessTokenInput(request.TokenId), ct);
        return TypedResults.NoContent();
    }
}
