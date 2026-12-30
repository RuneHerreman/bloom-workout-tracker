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
    /// <summary>Empty for a source whose access token doesn't expire.</summary>
    public string RefreshToken { get; private set; } = string.Empty;
    public DateTime ExpiresAt { get; private set; }
    public string AccountName { get; private set; } = string.Empty;
    public DateTime ConnectedAt { get; private set; }
    /// <summary>When Bloom last asked the source for new activities.</summary>
    public DateTime? LastSyncedAt { get; private set; }
    /// <summary>Start of the newest activity seen: the next sync asks for activities after it. Kept apart from
    /// <see cref="LastSyncedAt"/> so an activity uploaded after a sync that ran while it was being recorded still arrives.</summary>
    public DateTime? SyncedThrough { get; private set; }
    /// <summary>When Bloom last read this source's health data (sleep, steps, heart rate): a second cursor for sources that deliver more
    /// than activities, kept apart so the two syncs don't hold each other back.</summary>
    public DateTime? HealthSyncedAt { get; private set; }
    /// <summary>Older nights were read again once for their stage timelines (stored since the hypnogram; nights imported
    /// before it had only stage totals). Done once per connection.</summary>
    public bool SleepStagesBackfilled { get; private set; }
    /// <summary>When the person was mailed that this app needs reconnecting; cleared once a sync works again, so a broken app is
    /// mailed about once.</summary>
    public DateTime? ReconnectEmailSentAt { get; private set; }
    /// <summary>Our id for this person's webhook subscription at the source, for sources that push notifications.</summary>
    public string? SubscriptionId { get; private set; }

    /// <summary>The kinds of activity a rule can pick (see <see cref="InboxActivity.Category"/>).</summary>
    public static readonly IReadOnlyList<string> InboxCategories = ["running", "cycling", "walking", "swimming", "strength", "other"];
    public const int MaxInboxMinutes = 600;
    /// <summary>With <see cref="InboxMode.Auto"/>: what a new connection suggests as the shortest activity logged at once.</summary>
    public const int DefaultInboxMinutes = 20;

    /// <summary>What happens to activities the source reports: wait in the inbox, be logged by the rules, or not be fetched.
    /// A new connection, from any source, starts in <see cref="InboxMode.Inbox"/> (see <see cref="Create"/>): nothing is
    /// logged until the person says so.</summary>
    public InboxMode InboxMode { get; private set; } = InboxMode.Inbox;
    /// <summary>With <see cref="InboxMode.Auto"/>: shorter activities wait in the inbox.</summary>
    public int InboxMinMinutes { get; private set; }
    /// <summary>With <see cref="InboxMode.Auto"/>: only these kinds are logged at once; empty means every kind. Comma separated.</summary>
    public string InboxCategoryRules { get; private set; } = string.Empty;

    /// <summary>With <see cref="InboxMode.Auto"/>: an activity that overlaps a workout the person logged themselves waits in the inbox
    /// even when the rules take it, because it is probably that workout. Off by default (everything is logged).</summary>
    public bool InboxReviewOverlaps { get; private set; }

    public IReadOnlyList<string> InboxCategoryList =>
        InboxCategoryRules.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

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
        var connection = new ActivitySourceConnection(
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
        // The default for every source: activities wait in the inbox ("Ask me"), and so does one that overlaps a workout
        // the person logged, should they switch to logging automatically later.
        connection.SetInboxRules(InboxMode.Inbox, DefaultInboxMinutes, []);
        connection.ReviewOverlaps(true);
        return connection;
    }

    public void MarkSynced(DateTime syncedAt, DateTime? newestActivityStart)
    {
        LastSyncedAt = syncedAt;
        ReconnectEmailSentAt = null;
        if (newestActivityStart > SyncedThrough || SyncedThrough is null) SyncedThrough = newestActivityStart;
    }

    /// <summary>New tokens after a reconnect or a refresh. A source that doesn't send a new refresh token on refresh keeps the one we have.</summary>
    public void UpdateTokens(string accessToken, string? refreshToken, DateTime expiresAt)
    {
        AccessToken = accessToken;
        if (!string.IsNullOrWhiteSpace(refreshToken)) RefreshToken = refreshToken;
        ExpiresAt = expiresAt;
    }

    public void MarkHealthSynced(DateTime syncedAt)
    {
        HealthSyncedAt = syncedAt;
        ReconnectEmailSentAt = null;
    }

    public void MarkReconnectEmailSent(DateTime sentAt) => ReconnectEmailSentAt = sentAt;

    public void MarkSleepStagesBackfilled() => SleepStagesBackfilled = true;

    public void ReviewOverlaps(bool review) => InboxReviewOverlaps = review;

    public void SetSubscription(string? subscriptionId) => SubscriptionId = string.IsNullOrWhiteSpace(subscriptionId) ? null : subscriptionId;

    public void SetInboxRules(InboxMode mode, int minMinutes, IEnumerable<string> categories)
    {
        if (minMinutes is < 0 or > MaxInboxMinutes) throw new ArgumentOutOfRangeException(nameof(minMinutes), $"Minutes must be between 0 and {MaxInboxMinutes}.");
        var wanted = categories.Select(c => c.Trim().ToLowerInvariant()).Distinct().ToList();
        if (wanted.Any(c => !InboxCategories.Contains(c))) throw new ArgumentException("Unknown kind of activity.", nameof(categories));
        InboxMode = mode;
        InboxMinMinutes = minMinutes;
        InboxCategoryRules = string.Join(',', InboxCategories.Where(wanted.Contains));
    }

    /// <summary>Whether the rules take this activity in without asking.</summary>
    public bool AutoAccepts(InboxActivity activity) =>
        InboxMode == InboxMode.Auto
        && activity.DurationMinutes >= InboxMinMinutes
        && (InboxCategoryList.Count == 0 || InboxCategoryList.Contains(activity.Category));

    public bool IsExpired() => DateTime.UtcNow >= ExpiresAt.AddMinutes(-5);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Source);
        Asserts.EnsureNotEmpty(ExternalAccountId);
        Asserts.EnsureNotEmpty(AccessToken);
    }
}
