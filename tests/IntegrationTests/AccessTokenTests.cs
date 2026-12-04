using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>Personal access tokens (#39) through the real HTTP pipeline: issue, scopes, revoke, expiry.</summary>
[Collection(PostgresCollection.Name)]
public class AccessTokenTests(PostgresFixture db)
{
    private const string Tokens = "/api/users/me/access-tokens";

    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>A client with no cookie that only carries the token.</summary>
    private static HttpClient WithToken(BloomApiFactory factory, string secret)
    {
        var client = factory.NewClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    private static async Task<(Guid Id, string Secret)> Create(HttpClient session, string[] scopes, int? expiresInDays = null)
    {
        var response = await session.PostAsJsonAsync(Tokens, new { name = $"test {Guid.NewGuid():N}", scopes, expiresInDays });
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (body.GetProperty("token").GetProperty("id").GetGuid(), body.GetProperty("secret").GetString()!);
    }

    [SkippableFact]
    public async Task A_new_token_is_shown_once_and_only_its_hash_is_stored()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);

        var (id, secret) = await Create(session, ["read"]);

        Assert.StartsWith("bloom_pat_", secret, StringComparison.Ordinal);
        var list = await session.GetStringAsync(Tokens);
        Assert.Contains(id.ToString(), list, StringComparison.Ordinal);
        Assert.DoesNotContain(secret, list, StringComparison.Ordinal);
        Assert.DoesNotContain("secret", list, StringComparison.OrdinalIgnoreCase);

        using var scope = factory.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        var stored = await ctx.AccessTokens.AsNoTracking().SingleAsync(t => t.Id == new Bloom.Domain.AccessTokens.AccessTokenId(id));
        Assert.NotEqual(secret, stored.SecretHash);
        Assert.DoesNotContain(secret, stored.SecretHash, StringComparison.Ordinal);
    }

    [SkippableFact]
    public async Task A_token_can_only_do_what_its_scopes_allow()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var (_, ingestOnly) = await Create(session, ["ingest:write"]);
        var (_, readOnly) = await Create(session, ["read"]);
        var (_, readWrite) = await Create(session, ["read", "write"]);

        using var ingest = WithToken(factory, ingestOnly);
        using var reader = WithToken(factory, readOnly);
        using var writer = WithToken(factory, readWrite);

        Assert.Equal(HttpStatusCode.Forbidden, (await ingest.GetAsync("/api/users/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await reader.GetAsync("/api/users/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsJsonAsync("/api/users/me/technical-points", new { technicalPoints = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await writer.GetAsync("/api/body")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await writer.PutAsJsonAsync("/api/users/me/technical-points", new { technicalPoints = "via token" })).StatusCode);
    }

    [SkippableFact]
    public async Task No_token_can_manage_tokens_change_the_password_or_delete_the_account()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var (_, all) = await Create(session, ["ingest:write", "read", "write"]);
        using var client = WithToken(factory, all);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Tokens)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Tokens, new { name = "more", scopes = new[] { "read" } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/users/me/change-password",
            new { oldPassword = BloomApiFactory.SeedPassword, newPassword = "hijacked-password" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync("/api/users/me")).StatusCode);
    }

    [SkippableFact]
    public async Task A_revoked_token_gets_401()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var (id, secret) = await Create(session, ["read"]);
        using var client = WithToken(factory, secret);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/users/me")).StatusCode);

        var revoke = await session.DeleteAsync($"{Tokens}/{id}");

        Assert.Equal(HttpStatusCode.NoContent, revoke.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/users/me")).StatusCode);
    }

    [SkippableFact]
    public async Task An_expired_token_gets_401()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var (id, secret) = await Create(session, ["read"], expiresInDays: 1);
        using var client = WithToken(factory, secret);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/users/me")).StatusCode);

        using (var scope = factory.Services.CreateScope())
        {
            var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
            await ctx.Database.ExecuteSqlAsync($"""UPDATE "AccessTokens" SET "ExpiresAt" = now() - interval '1 minute' WHERE "Id" = {id}""");
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/users/me")).StatusCode);
    }

    [SkippableFact]
    public async Task An_unknown_token_gets_401_and_the_session_still_works()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var bogus = WithToken(factory, "bloom_pat_not-a-real-token");
        using var session = await SignedIn(factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await bogus.GetAsync("/api/users/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/users/me")).StatusCode);
    }

    [SkippableFact]
    public async Task The_list_shows_name_scopes_created_and_last_used()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var (id, secret) = await Create(session, ["read"], expiresInDays: 30);
        using var client = WithToken(factory, secret);
        await client.GetAsync("/api/users/me");

        var list = await session.GetFromJsonAsync<JsonElement>(Tokens);
        var token = list.EnumerateArray().Single(t => t.GetProperty("id").GetGuid() == id);

        Assert.StartsWith("test ", token.GetProperty("name").GetString(), StringComparison.Ordinal);
        Assert.Equal(["read"], token.GetProperty("scopes").EnumerateArray().Select(s => s.GetString()));
        Assert.Equal(JsonValueKind.String, token.GetProperty("createdAt").ValueKind);
        Assert.Equal(JsonValueKind.String, token.GetProperty("expiresAt").ValueKind);
        Assert.Equal(JsonValueKind.String, token.GetProperty("lastUsedAt").ValueKind);
        Assert.False(token.GetProperty("expired").GetBoolean());
    }
}
