using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Bloom.Infrastructure.Auth;

/// <summary>
/// The schemes behind <c>RequireAuthorization()</c>. <see cref="Default"/> picks per request: a personal access token
/// (<c>Authorization: Bearer bloom_pat_…</c>) goes to <see cref="PersonalAccessToken"/>, anything else (the session
/// cookie, or a JWT in the header from the API docs) to <see cref="Session"/>.
/// </summary>
public static class AuthSchemes
{
    public const string Default = "Bloom";
    public const string Session = "Bearer";
    public const string PersonalAccessToken = "PersonalAccessToken";

    /// <summary>On a principal from <see cref="PersonalAccessToken"/>: one claim per scope it was given.</summary>
    public const string ScopeClaim = "scope";

    public static string Select(HttpContext context) =>
        AccessTokenAuthenticationHandler.ReadSecret(context.Request) is null ? Session : PersonalAccessToken;
}

/// <summary>Signs a request in as the owner of the personal access token in its Authorization header.</summary>
public sealed class AccessTokenAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder
) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    private const string BearerPrefix = "Bearer ";

    public static string? ReadSecret(HttpRequest request)
    {
        var header = request.Headers[HeaderNames.Authorization].ToString();
        if (!header.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase)) return null;
        var value = header[BearerPrefix.Length..].Trim();
        return value.StartsWith(Sha256AccessTokenSecrets.Prefix, StringComparison.Ordinal) ? value : null;
    }

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var secret = ReadSecret(Request);
        if (secret is null) return AuthenticateResult.NoResult();

        var useCase = Context.RequestServices.GetRequiredService<IUseCase<AuthenticateAccessTokenInput, AuthenticateAccessTokenOutput>>();
        try
        {
            var output = await useCase.Execute(new AuthenticateAccessTokenInput(secret), Context.RequestAborted);

            List<Claim> claims =
            [
                new(JwtRegisteredClaimNames.Sub, output.UserId.Value.ToString()),
                new(JwtRegisteredClaimNames.Jti, output.TokenId.ToString()),
            ];
            claims.AddRange(AccessTokenScopeNames.Format(output.Scopes).Select(s => new Claim(AuthSchemes.ScopeClaim, s)));

            var identity = new ClaimsIdentity(claims, Scheme.Name);
            return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
        }
        catch (UnauthenticatedException ex)
        {
            return AuthenticateResult.Fail(ex.Message);
        }
    }
}
