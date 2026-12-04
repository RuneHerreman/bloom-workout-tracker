using Bloom.Domain.AccessTokens;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.AccessTokens;

/// <summary>A personal access token as the API returns it; never carries the secret.</summary>
public sealed record AccessTokenData(
    Guid Id,
    string Name,
    IReadOnlyList<string> Scopes,
    DateTime CreatedAt,
    DateTime? ExpiresAt,
    DateTime? LastUsedAt,
    bool Expired
);

/// <summary>The scopes as they appear on the wire (<c>ingest:write</c>, <c>read</c>, <c>write</c>).</summary>
public static class AccessTokenScopeNames
{
    public const string IngestWrite = "ingest:write";
    public const string Read = "read";
    public const string Write = "write";

    private static readonly (string Name, AccessTokenScopes Scope)[] Known =
    [
        (IngestWrite, AccessTokenScopes.IngestWrite),
        (Read, AccessTokenScopes.Read),
        (Write, AccessTokenScopes.Write),
    ];

    public static IReadOnlyList<string> All { get; } = Known.Select(k => k.Name).ToList();

    public static AccessTokenScopes Parse(IEnumerable<string> names)
    {
        var scopes = AccessTokenScopes.None;
        foreach (var name in names)
        {
            var match = Known.FirstOrDefault(k => k.Name == name);
            if (match.Name is null)
                throw new InvalidAccessTokenException($"Unknown scope '{name}'. Use {string.Join(", ", All)}.");
            scopes |= match.Scope;
        }
        if (scopes == AccessTokenScopes.None)
            throw new InvalidAccessTokenException("Choose at least one scope.");
        return scopes;
    }

    public static AccessTokenScopes ParseOne(string name) =>
        Known.FirstOrDefault(k => k.Name == name).Scope;

    public static IReadOnlyList<string> Format(AccessTokenScopes scopes) =>
        Known.Where(k => (scopes & k.Scope) == k.Scope).Select(k => k.Name).ToList();

    internal static AccessTokenData ToData(this AccessToken token, DateTime now) =>
        new(token.Id.Value, token.Name, Format(token.Scopes), token.CreatedAt, token.ExpiresAt, token.LastUsedAt, token.IsExpired(now));
}
