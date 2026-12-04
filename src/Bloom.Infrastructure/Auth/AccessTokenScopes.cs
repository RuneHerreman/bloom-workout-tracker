using Bloom.Application.AccessTokens;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace Bloom.Infrastructure.Auth;

/// <summary>What a personal access token needs to call an endpoint. Without it: GET reads, everything else writes.</summary>
public sealed record AccessTokenScopeMetadata(string? Scope, bool SessionOnly);

public static class AccessTokenEndpointConventions
{
    /// <summary>A personal access token calling this endpoint needs <paramref name="scope"/>.</summary>
    public static TBuilder RequireScope<TBuilder>(this TBuilder builder, string scope) where TBuilder : IEndpointConventionBuilder =>
        builder.WithMetadata(new AccessTokenScopeMetadata(scope, SessionOnly: false));

    /// <summary>
    /// Only a signed-in person may call this (managing tokens, password, deleting the account): a personal access
    /// token gets 403 whatever its scopes, so a leaked token can't make more tokens or lock its owner out.
    /// </summary>
    public static TBuilder SessionOnly<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.WithMetadata(new AccessTokenScopeMetadata(null, SessionOnly: true));
}

/// <summary>Part of the default policy: a personal access token must hold the scope the endpoint asks for.</summary>
public sealed class AccessTokenScopeRequirement : IAuthorizationRequirement;

public sealed class AccessTokenScopeHandler : AuthorizationHandler<AccessTokenScopeRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, AccessTokenScopeRequirement requirement)
    {
        if (context.User.Identity is not { IsAuthenticated: true } identity)
            return Task.CompletedTask;

        // A browser session can do everything its user can.
        if (identity.AuthenticationType != AuthSchemes.PersonalAccessToken)
        {
            context.Succeed(requirement);
            return Task.CompletedTask;
        }

        if (context.Resource is not HttpContext http)
            return Task.CompletedTask;

        var required = RequiredScope(http);
        if (required is not null && context.User.HasClaim(AuthSchemes.ScopeClaim, required))
            context.Succeed(requirement);

        return Task.CompletedTask;
    }

    /// <summary>The scope a token needs for this request, or null when no token may make it.</summary>
    public static string? RequiredScope(HttpContext http)
    {
        var metadata = http.GetEndpoint()?.Metadata.GetMetadata<AccessTokenScopeMetadata>();
        if (metadata is { SessionOnly: true }) return null;
        if (metadata?.Scope is { } scope) return scope;

        var method = http.Request.Method;
        return HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method)
            ? AccessTokenScopeNames.Read
            : AccessTokenScopeNames.Write;
    }
}
