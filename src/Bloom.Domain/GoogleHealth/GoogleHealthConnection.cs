using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.GoogleHealth;

public readonly record struct GoogleHealthConnectionId(Guid Value) : IEntityId;

/// <summary>
/// A user's link to their Google Health account: the OAuth tokens (encrypted at rest), the Google Health user id
/// that webhook notifications name, and how far syncing got.
/// </summary>
public class GoogleHealthConnection : AggregateRoot<GoogleHealthConnectionId>
{
    public const int MaxHealthUserIdLength = 200;

    public UserId UserId { get; private set; }
    /// <summary>Google's id for this person in the Health API (<c>healthUserId</c>); notifications are keyed by it.</summary>
    public string HealthUserId { get; private set; } = string.Empty;
    public string AccessToken { get; private set; } = string.Empty;
    public string RefreshToken { get; private set; } = string.Empty;
    public DateTime ExpiresAt { get; private set; }
    public DateTime ConnectedAt { get; private set; }
    public DateTime? LastSyncedAt { get; private set; }
    /// <summary>Our id for this user's webhook subscription at Google, when one was created.</summary>
    public string? SubscriptionId { get; private set; }

    private GoogleHealthConnection() { }

    private GoogleHealthConnection(GoogleHealthConnectionId id, UserId userId, string healthUserId,
        string accessToken, string refreshToken, DateTime expiresAt) : base(id)
    {
        UserId = userId;
        HealthUserId = healthUserId.Trim();
        AccessToken = accessToken;
        RefreshToken = refreshToken;
        ExpiresAt = expiresAt;
        ConnectedAt = DateTime.UtcNow;
    }

    public static GoogleHealthConnection Create(UserId userId, string healthUserId, string accessToken, string refreshToken, DateTime expiresAt)
    {
        var c = new GoogleHealthConnection(EntityId.New<GoogleHealthConnectionId>(), userId, healthUserId, accessToken, refreshToken, expiresAt);
        c.ValidateState();
        return c;
    }

    /// <summary>
    /// New tokens after a reconnect or a refresh. Google usually doesn't send a new refresh token on refresh,
    /// so a missing one keeps the one we have.
    /// </summary>
    public void UpdateTokens(string accessToken, string? refreshToken, DateTime expiresAt)
    {
        AccessToken = accessToken;
        if (!string.IsNullOrWhiteSpace(refreshToken)) RefreshToken = refreshToken;
        ExpiresAt = expiresAt;
        ValidateState();
    }

    public void MarkSynced(DateTime syncedAt) => LastSyncedAt = syncedAt;

    public void SetSubscription(string? subscriptionId) => SubscriptionId = string.IsNullOrWhiteSpace(subscriptionId) ? null : subscriptionId;

    /// <summary>Expired, or about to: refresh before using it.</summary>
    public bool IsExpired(DateTime now) => now >= ExpiresAt.AddMinutes(-5);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(AccessToken);
        Asserts.EnsureNotEmpty(RefreshToken);
        if (string.IsNullOrWhiteSpace(HealthUserId) || HealthUserId.Length > MaxHealthUserIdLength)
            throw new ArgumentException("A Google Health user id is required.", nameof(HealthUserId));
    }
}
