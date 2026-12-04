using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.AccessTokens;

public readonly record struct AccessTokenId(Guid Value) : IEntityId;

/// <summary>What a personal access token may do. Browser sessions can do everything; a token only what it was given.</summary>
[Flags]
public enum AccessTokenScopes
{
    None = 0,

    /// <summary>Push health data through the ingest API, nothing else.</summary>
    IngestWrite = 1,

    /// <summary>Read your data (GET requests).</summary>
    Read = 2,

    /// <summary>Change your data (POST, PUT, PATCH, DELETE).</summary>
    Write = 4,

    All = IngestWrite | Read | Write
}

/// <summary>
/// A personal access token: lets a script, phone automation or AI tool call the API as its owner without a password
/// or browser session. Only a hash of the secret is kept; the secret itself is shown once when the token is made.
/// Revoking a token removes it.
/// </summary>
public class AccessToken : AggregateRoot<AccessTokenId>
{
    public const int MaxNameLength = 64;
    public const int MaxLifetimeDays = 3650;

    /// <summary>Last-used is a date for the token list, not an audit log: write it at most this often.</summary>
    public static readonly TimeSpan LastUsedResolution = TimeSpan.FromMinutes(5);

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string SecretHash { get; private set; } = string.Empty;
    public AccessTokenScopes Scopes { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? ExpiresAt { get; private set; }
    public DateTime? LastUsedAt { get; private set; }

    private AccessToken() { }

    private AccessToken(AccessTokenId id, UserId userId, string name, string secretHash, AccessTokenScopes scopes, DateTime createdAt, DateTime? expiresAt)
        : base(id)
    {
        UserId = userId;
        Name = name.Trim();
        SecretHash = secretHash;
        Scopes = scopes;
        CreatedAt = createdAt;
        ExpiresAt = expiresAt;
    }

    /// <param name="expiresInDays">Days until the token stops working, or null for a token that never expires.</param>
    public static AccessToken Create(UserId userId, string name, string secretHash, AccessTokenScopes scopes, DateTime now, int? expiresInDays)
    {
        if (expiresInDays is { } days && (days < 1 || days > MaxLifetimeDays))
            throw new ArgumentOutOfRangeException(nameof(expiresInDays), $"A token lives between 1 and {MaxLifetimeDays} days.");

        var token = new AccessToken(EntityId.New<AccessTokenId>(), userId, name ?? string.Empty, secretHash, scopes, now,
            expiresInDays is { } d ? now.AddDays(d) : null);
        token.ValidateState();
        return token;
    }

    public bool IsExpired(DateTime now) => ExpiresAt is { } expiresAt && now >= expiresAt;

    public bool Allows(AccessTokenScopes scope) => scope != AccessTokenScopes.None && (Scopes & scope) == scope;

    /// <summary>Records a use; returns whether anything changed (uses within <see cref="LastUsedResolution"/> don't).</summary>
    public bool MarkUsed(DateTime now)
    {
        if (LastUsedAt is { } last && now - last < LastUsedResolution) return false;
        LastUsedAt = now;
        return true;
    }

    public static bool IsValidName(string? name) =>
        !string.IsNullOrWhiteSpace(name) && name.Trim().Length <= MaxNameLength;

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (!IsValidName(Name))
            throw new ArgumentException($"A token needs a name of at most {MaxNameLength} characters.", nameof(Name));
        if (string.IsNullOrWhiteSpace(SecretHash))
            throw new ArgumentException("A token needs the hash of its secret.", nameof(SecretHash));
        if (Scopes == AccessTokenScopes.None || (Scopes & ~AccessTokenScopes.All) != 0)
            throw new ArgumentException("A token needs at least one known scope.", nameof(Scopes));
    }
}
