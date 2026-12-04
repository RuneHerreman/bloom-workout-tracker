using Bloom.Domain.AccessTokens;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.AccessTokens;

public sealed class AccessTokenTests
{
    private static readonly UserId User = EntityId.New<UserId>();
    private static readonly DateTime Now = new(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);

    private static AccessToken Make(AccessTokenScopes scopes = AccessTokenScopes.Read, int? days = null, string name = "Shortcut") =>
        AccessToken.Create(User, name, "hash", scopes, Now, days);

    [Fact]
    public void Create_KeepsWhatItWasGiven_AndTrimsTheName()
    {
        var token = Make(AccessTokenScopes.Read | AccessTokenScopes.Write, days: 30, name: "  Phone  ");

        Assert.Equal("Phone", token.Name);
        Assert.Equal(User, token.UserId);
        Assert.Equal(Now, token.CreatedAt);
        Assert.Equal(Now.AddDays(30), token.ExpiresAt);
        Assert.Null(token.LastUsedAt);
    }

    [Fact]
    public void Create_WithoutExpiry_NeverExpires()
    {
        var token = Make();

        Assert.Null(token.ExpiresAt);
        Assert.False(token.IsExpired(Now.AddYears(50)));
    }

    [Fact]
    public void IsExpired_FromTheExpiryMomentOn()
    {
        var token = Make(days: 1);

        Assert.False(token.IsExpired(Now.AddDays(1).AddTicks(-1)));
        Assert.True(token.IsExpired(Now.AddDays(1)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_WithoutAName_Throws(string name) =>
        Assert.Throws<ArgumentException>(() => Make(name: name));

    [Fact]
    public void Create_WithTooLongAName_Throws() =>
        Assert.Throws<ArgumentException>(() => Make(name: new string('x', AccessToken.MaxNameLength + 1)));

    [Fact]
    public void Create_WithoutScopes_Throws() =>
        Assert.Throws<ArgumentException>(() => Make(AccessTokenScopes.None));

    [Theory]
    [InlineData(0)]
    [InlineData(AccessToken.MaxLifetimeDays + 1)]
    public void Create_WithLifetimeOutOfRange_Throws(int days) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => Make(days: days));

    [Fact]
    public void Allows_OnlyTheScopesItWasGiven()
    {
        var token = Make(AccessTokenScopes.IngestWrite);

        Assert.True(token.Allows(AccessTokenScopes.IngestWrite));
        Assert.False(token.Allows(AccessTokenScopes.Read));
        Assert.False(token.Allows(AccessTokenScopes.Write));
        Assert.False(token.Allows(AccessTokenScopes.None));
    }

    [Fact]
    public void MarkUsed_WritesAtMostOncePerResolution()
    {
        var token = Make();

        Assert.True(token.MarkUsed(Now));
        Assert.False(token.MarkUsed(Now + AccessToken.LastUsedResolution - TimeSpan.FromSeconds(1)));
        Assert.Equal(Now, token.LastUsedAt);

        Assert.True(token.MarkUsed(Now + AccessToken.LastUsedResolution));
        Assert.Equal(Now + AccessToken.LastUsedResolution, token.LastUsedAt);
    }
}
