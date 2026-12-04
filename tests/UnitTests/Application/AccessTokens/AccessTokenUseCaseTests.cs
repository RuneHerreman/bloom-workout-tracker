using Bloom.Application.AccessTokens;
using Bloom.Domain.AccessTokens;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.AccessTokens;

public sealed class AccessTokenUseCaseTests : ApplicationTestBase
{
    private static readonly UserId Owner = EntityId.New<UserId>();
    private readonly StubAccessTokenSecrets _secrets = new();

    private CreateAccessToken Create(UserId? user = null) =>
        new(UnitOfWork, StubCurrentUser.With(user ?? Owner), _secrets, CreateLogger<CreateAccessToken>());

    private AuthenticateAccessToken Authenticate() => new(UnitOfWork, _secrets);

    [Fact]
    public async Task Create_ReturnsTheSecretOnce_AndStoresOnlyItsHash()
    {
        var output = await Create().Execute(new CreateAccessTokenInput("Shortcut", ["ingest:write", "read"], 90));

        Assert.Equal("bloom_pat_1", output.Secret);
        Assert.Equal(["ingest:write", "read"], output.Token.Scopes);
        Assert.NotNull(output.Token.ExpiresAt);

        var stored = Assert.Single(AccessTokenRepository.All);
        Assert.Equal("hash:bloom_pat_1", stored.SecretHash);
        Assert.Equal(AccessTokenScopes.IngestWrite | AccessTokenScopes.Read, stored.Scopes);

        // Nothing returned afterwards carries the secret.
        var list = await new ListAccessTokens(UnitOfWork, StubCurrentUser.With(Owner)).Execute(new ListAccessTokensInput());
        var listed = Assert.Single(list.Tokens);
        Assert.DoesNotContain(typeof(AccessTokenData).GetProperties(), p => p.Name.Contains("Secret", StringComparison.Ordinal));
        Assert.Equal("Shortcut", listed.Name);
    }

    [Theory]
    [InlineData("admin")]
    [InlineData("READ")]
    public async Task Create_WithAnUnknownScope_IsRefused(string scope) =>
        await Assert.ThrowsAsync<InvalidAccessTokenException>(() => Create().Execute(new CreateAccessTokenInput("x", [scope])));

    [Fact]
    public async Task Create_WithoutScopes_IsRefused() =>
        await Assert.ThrowsAsync<InvalidAccessTokenException>(() => Create().Execute(new CreateAccessTokenInput("x", [])));

    [Theory]
    [InlineData("", 30)]
    [InlineData("ok", 0)]
    [InlineData("ok", 3651)]
    public async Task Create_WithBadNameOrLifetime_IsRefused(string name, int days) =>
        await Assert.ThrowsAsync<InvalidAccessTokenException>(() => Create().Execute(new CreateAccessTokenInput(name, ["read"], days)));

    [Fact]
    public async Task List_ShowsOnlyMyTokens_NewestFirst()
    {
        await Create().Execute(new CreateAccessTokenInput("first", ["read"]));
        await Create(EntityId.New<UserId>()).Execute(new CreateAccessTokenInput("someone else's", ["read"]));
        await Task.Delay(5);
        await Create().Execute(new CreateAccessTokenInput("second", ["write"]));

        var output = await new ListAccessTokens(UnitOfWork, StubCurrentUser.With(Owner)).Execute(new ListAccessTokensInput());

        Assert.Equal(["second", "first"], output.Tokens.Select(t => t.Name));
    }

    [Fact]
    public async Task Authenticate_KnownToken_GivesItsOwnerAndScopes_AndRecordsTheUse()
    {
        var created = await Create().Execute(new CreateAccessTokenInput("Shortcut", ["ingest:write"]));

        var output = await Authenticate().Execute(new AuthenticateAccessTokenInput(created.Secret));

        Assert.Equal(Owner, output.UserId);
        Assert.Equal(AccessTokenScopes.IngestWrite, output.Scopes);
        Assert.NotNull(Assert.Single(AccessTokenRepository.All).LastUsedAt);
    }

    [Fact]
    public async Task Authenticate_RevokedToken_IsRefused()
    {
        var created = await Create().Execute(new CreateAccessTokenInput("Shortcut", ["read"]));
        await new RevokeAccessToken(UnitOfWork, StubCurrentUser.With(Owner), CreateLogger<RevokeAccessToken>())
            .Execute(new RevokeAccessTokenInput(created.Token.Id));

        Assert.Empty(AccessTokenRepository.All);
        await Assert.ThrowsAsync<UnauthenticatedException>(() => Authenticate().Execute(new AuthenticateAccessTokenInput(created.Secret)));
    }

    [Fact]
    public async Task Authenticate_ExpiredToken_IsRefused()
    {
        var token = AccessToken.Create(Owner, "old", _secrets.Hash("bloom_pat_old"), AccessTokenScopes.Read, DateTime.UtcNow.AddDays(-10), 1);
        await AccessTokenRepository.Save(token);

        await Assert.ThrowsAsync<UnauthenticatedException>(() => Authenticate().Execute(new AuthenticateAccessTokenInput("bloom_pat_old")));
    }

    [Theory]
    [InlineData("")]
    [InlineData("bloom_pat_never-made")]
    public async Task Authenticate_UnknownToken_IsRefused(string secret) =>
        await Assert.ThrowsAsync<UnauthenticatedException>(() => Authenticate().Execute(new AuthenticateAccessTokenInput(secret)));

    [Fact]
    public async Task Revoke_SomeoneElsesToken_LooksLikeAMissingOne()
    {
        var theirs = await Create(EntityId.New<UserId>()).Execute(new CreateAccessTokenInput("theirs", ["read"]));

        await Assert.ThrowsAsync<AccessTokenNotFoundException>(() =>
            new RevokeAccessToken(UnitOfWork, StubCurrentUser.With(Owner), CreateLogger<RevokeAccessToken>())
                .Execute(new RevokeAccessTokenInput(theirs.Token.Id)));
        Assert.Single(AccessTokenRepository.All);
    }

    [Fact]
    public void ScopeNames_RoundTrip()
    {
        var scopes = AccessTokenScopeNames.Parse(["write", "ingest:write"]);

        Assert.Equal(AccessTokenScopes.IngestWrite | AccessTokenScopes.Write, scopes);
        Assert.Equal(["ingest:write", "write"], AccessTokenScopeNames.Format(scopes));
    }
}
