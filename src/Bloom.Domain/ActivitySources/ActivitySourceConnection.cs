using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public readonly record struct ActivitySourceConnectionId(Guid Value) : IEntityId;

/// <summary>
/// A person's link to an app that records their activities (Strava, Garmin, ...). <see cref="Source"/> names the app;
/// the domain doesn't care which one it is. One connection per person per source.
/// </summary>
public class ActivitySourceConnection : AggregateRoot<ActivitySourceConnectionId>
{
    public UserId UserId { get; private set; }
    /// <summary>Which app this is ("strava"); also the prefix of the external ids of what it imported.</summary>
    public string Source { get; private set; } = string.Empty;
    /// <summary>The person's account id at the source (Strava's athlete id).</summary>
    public string ExternalAccountId { get; private set; } = string.Empty;
    public string AccessToken { get; private set; } = string.Empty;
    public string RefreshToken { get; private set; } = string.Empty;
    public DateTime ExpiresAt { get; private set; }
    public string AccountName { get; private set; } = string.Empty;
    public DateTime ConnectedAt { get; private set; }
    /// <summary>When Bloom last asked the source for new activities.</summary>
    public DateTime? LastSyncedAt { get; private set; }
    /// <summary>Start of the newest activity seen: the next sync asks for activities after it. Kept apart from
    /// <see cref="LastSyncedAt"/> so an activity uploaded after a sync that ran while it was being recorded still arrives.</summary>
    public DateTime? SyncedThrough { get; private set; }

    private ActivitySourceConnection() { }

    private ActivitySourceConnection(
        ActivitySourceConnectionId id,
        UserId userId,
        string source,
        string externalAccountId,
        string accessToken,
        string refreshToken,
        DateTime expiresAt,
        string accountName,
        DateTime connectedAt) : base(id)
    {
        UserId = userId;
        Source = source;
        ExternalAccountId = externalAccountId;
        AccessToken = accessToken;
        RefreshToken = refreshToken;
        ExpiresAt = expiresAt;
        AccountName = accountName;
        ConnectedAt = connectedAt;
    }

    public static ActivitySourceConnection Create(
        UserId userId,
        string source,
        string externalAccountId,
        string accessToken,
        string refreshToken,
        DateTime expiresAt,
        string accountName)
    {
        return new ActivitySourceConnection(
            EntityId.New<ActivitySourceConnectionId>(),
            userId,
            source,
            externalAccountId,
            accessToken,
            refreshToken,
            expiresAt,
            accountName,
            DateTime.UtcNow
        );
    }

    public void MarkSynced(DateTime syncedAt, DateTime? newestActivityStart)
    {
        LastSyncedAt = syncedAt;
        if (newestActivityStart > SyncedThrough || SyncedThrough is null) SyncedThrough = newestActivityStart;
    }

    public void UpdateTokens(string accessToken, string refreshToken, DateTime expiresAt)
    {
        AccessToken = accessToken;
        RefreshToken = refreshToken;
        ExpiresAt = expiresAt;
    }

    public bool IsExpired() => DateTime.UtcNow >= ExpiresAt.AddMinutes(-5);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Source);
        Asserts.EnsureNotEmpty(ExternalAccountId);
        Asserts.EnsureNotEmpty(AccessToken);
        Asserts.EnsureNotEmpty(RefreshToken);
    }
}
