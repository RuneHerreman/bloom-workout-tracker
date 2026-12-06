using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.AccessTokens;

public static class AccessTokensEndpoints
{
    /// <summary>Managed from a signed-in browser only: a personal access token can't list, make or revoke tokens.</summary>
    public static RouteGroupBuilder MapAccessTokensEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder tokenGroup = app.MapGroup("/users/me/access-tokens")
            .WithTags("Access tokens")
            .RequireAuthorization()
            .SessionOnly();

        tokenGroup.MapGet("", ListAccessTokensController.Invoke)
            .WithName(nameof(ListAccessTokensController))
            .WithDescription("Your personal access tokens, newest first: name, scopes, created, expiry and last-used date. Never the secret.");

        tokenGroup.MapPost("", CreateAccessTokenController.Invoke)
            .WithName(nameof(CreateAccessTokenController))
            .WithDescription("Make a personal access token for scripts, phone automations and AI tools. Scopes: ingest:write, read, write. The secret is in this response only.");

        tokenGroup.MapDelete("/{TokenId:guid}", RevokeAccessTokenController.Invoke)
            .WithName(nameof(RevokeAccessTokenController))
            .WithDescription("Revoke a personal access token; requests with it get 401 from then on.");

        return tokenGroup;
    }
}
