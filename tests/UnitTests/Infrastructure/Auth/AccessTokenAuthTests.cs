using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace UnitTests.Infrastructure.Auth;

public sealed class AccessTokenAuthTests
{
    [Fact]
    public void Secrets_AreRandom_Prefixed_AndHashedOneWay()
    {
        var secrets = new Sha256AccessTokenSecrets();

        var a = secrets.NewSecret();
        var b = secrets.NewSecret();

        Assert.StartsWith("bloom_pat_", a, StringComparison.Ordinal);
        Assert.NotEqual(a, b);
        Assert.Equal(secrets.Hash(a), secrets.Hash(a));
        Assert.NotEqual(secrets.Hash(a), secrets.Hash(b));
        Assert.DoesNotContain(a, secrets.Hash(a), StringComparison.Ordinal);
        Assert.Equal(64, secrets.Hash(a).Length);
    }

    [Theory]
    [InlineData("Bearer bloom_pat_abc", "bloom_pat_abc")]
    [InlineData("bearer  bloom_pat_abc ", "bloom_pat_abc")]
    [InlineData("Bearer eyJhbGciOi.jwt", null)]
    [InlineData("Basic bloom_pat_abc", null)]
    [InlineData("", null)]
    public void Only_bloom_pat_bearer_headers_go_to_the_token_scheme(string header, string? secret)
    {
        var http = new DefaultHttpContext();
        if (header.Length > 0) http.Request.Headers.Authorization = header;

        Assert.Equal(secret, AccessTokenAuthenticationHandler.ReadSecret(http.Request));
        Assert.Equal(secret is null ? AuthSchemes.Session : AuthSchemes.PersonalAccessToken, AuthSchemes.Select(http));
    }

    [Theory]
    [InlineData("GET", "read")]
    [InlineData("HEAD", "read")]
    [InlineData("POST", "write")]
    [InlineData("PUT", "write")]
    [InlineData("PATCH", "write")]
    [InlineData("DELETE", "write")]
    public void Without_metadata_GET_needs_read_and_everything_else_write(string method, string scope)
    {
        var http = new DefaultHttpContext();
        http.Request.Method = method;

        Assert.Equal(scope, AccessTokenScopeHandler.RequiredScope(http));
    }

    [Fact]
    public void Endpoint_metadata_overrides_the_method_and_session_only_allows_no_token()
    {
        Assert.Equal("ingest:write", RequiredScopeWith(new AccessTokenScopeMetadata("ingest:write", false)));
        Assert.Null(RequiredScopeWith(new AccessTokenScopeMetadata(null, true)));
    }

    private static string? RequiredScopeWith(AccessTokenScopeMetadata metadata)
    {
        var http = new DefaultHttpContext();
        http.Request.Method = "POST";
        http.SetEndpoint(new Endpoint(_ => Task.CompletedTask, new EndpointMetadataCollection(metadata), "test"));
        return AccessTokenScopeHandler.RequiredScope(http);
    }
}
