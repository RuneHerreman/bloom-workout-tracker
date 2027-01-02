using Bloom.Domain.ActivitySources.ValueObjects;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public readonly record struct ActivitySourceConnectionId(Guid Value) : IEntityId;

/// <summary>Why planned workouts don't reach the app's calendar.</summary>
public enum PublishProblem
{
    /// <summary>The app refused: the access was withdrawn, or doesn't include the calendar. Only connecting again helps.</summary>
    AccessRefused,
    /// <summary>It didn't work this time (no answer, rate limit); tried again after <see cref="ActivitySourceConnection.PublishRetry"/>.</summary>
    Failed,
}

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
    /// <summary>Whether the days imported before Bloom read active minutes were read again for them; done once.</summary>
    public bool ActiveMinutesBackfilled { get; private set; }
    /// <summary>When the person was mailed that this app needs reconnecting; cleared once a sync works again, so a broken app is
    /// mailed about once.</summary>
    public DateTime? ReconnectEmailSentAt { get; private set; }
    /// <summary>Our id for this person's webhook subscription at the source, for sources that push notifications.</summary>
    public string? SubscriptionId { get; private set; }

    /// <summary>What went wrong the last time planned workouts were sent (#354); null when it worked, or nothing was sent yet.</summary>
    public PublishProblem? PublishProblem { get; private set; }
    public DateTime? PublishProblemAt { get; private set; }
    /// <summary>How long sending rests after it failed.</summary>
    public static readonly TimeSpan PublishRetry = TimeSpan.FromHours(1);

    /// <summary>The kinds of activity a rule can pick (see <see cref="InboxActivity.Category"/>).</summary>
    public static readonly IReadOnlyList<string> InboxCategories = ["running", "cycling", "walking", "swimming", "strength", "other"];
    public const int MaxInboxMinutes = 600;
    /// <summary>With <see cref="InboxMode.Auto"/>: what a new connection suggests as the shortest activity logged at once.</summary>
    public const int DefaultInboxMinutes = 20;
    /// <summary>This many activities of one category made everyday by hand are reason to suggest a rule for it.</summary>
    public const int MinEverydayForSuggestion = 3;
    private const int SuggestedMinutesStep = 5;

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

    /// <summary>What becomes everyday activity by itself (#392), before the <see cref="InboxMode.Auto"/> rules: at most one per category, none by default.</summary>
    public IReadOnlyList<EverydayRule> EverydayRules { get; private set; } = [];

    /// <summary>The categories the person had a rule for or said no to: Bloom doesn't suggest a rule for them (again). Comma separated.</summary>
    public string EverydayAnswered { get; private set; } = string.Empty;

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

    /// <summary>
    /// The person connected again. With another account at the source everything read so far says nothing about it, so
    /// syncing starts from the beginning; the rules they chose stay, those are about what they want.
    /// </summary>
    public void Reconnect(string externalAccountId, string accountName, string accessToken, string refreshToken, DateTime expiresAt)
    {
        var sameAccount = ExternalAccountId == externalAccountId;
        AccountName = accountName;
        UpdateTokens(accessToken, refreshToken, expiresAt);
        MarkPublished();
        if (sameAccount) return;

        ExternalAccountId = externalAccountId;
        // The old account's, also when the new one has none.
        RefreshToken = refreshToken;
        ConnectedAt = DateTime.UtcNow;
        LastSyncedAt = null;
        SyncedThrough = null;
        HealthSyncedAt = null;
        SleepStagesBackfilled = false;
        ActiveMinutesBackfilled = false;
        ReconnectEmailSentAt = null;
        SubscriptionId = null;
    }

    public void MarkHealthSynced(DateTime syncedAt)
    {
        HealthSyncedAt = syncedAt;
        ReconnectEmailSentAt = null;
    }

    public void MarkPublished()
    {
        PublishProblem = null;
        PublishProblemAt = null;
    }

    public void MarkPublishFailed(PublishProblem problem, DateTime at)
    {
        PublishProblem = problem;
        PublishProblemAt = at;
    }

    /// <summary>Whether planned workouts may be sent without the person asking: never after a refusal, and not right after a failure.</summary>
    public bool MayPublish(DateTime now) => PublishProblem switch
    {
        null => true,
        ActivitySources.PublishProblem.Failed => now - PublishProblemAt >= PublishRetry,
        _ => false,
    };

    public void MarkReconnectEmailSent(DateTime sentAt) => ReconnectEmailSentAt = sentAt;

    public void MarkSleepStagesBackfilled() => SleepStagesBackfilled = true;
    public void MarkActiveMinutesBackfilled() => ActiveMinutesBackfilled = true;

    public void ReviewOverlaps(bool review) => InboxReviewOverlaps = review;

    public void SetSubscription(string? subscriptionId) => SubscriptionId = string.IsNullOrWhiteSpace(subscriptionId) ? null : subscriptionId;

    public void SetInboxRules(InboxMode mode, int minMinutes, IEnumerable<string> categories)
    {
        if (minMinutes is < 0 or > MaxInboxMinutes) throw new ArgumentOutOfRangeException(nameof(minMinutes), $"Minutes must be between 0 and {MaxInboxMinutes}.");
        var wanted = categories.Select(KnownCategory).ToHashSet();
        InboxMode = mode;
        InboxMinMinutes = minMinutes;
        InboxCategoryRules = string.Join(',', InboxCategories.Where(wanted.Contains));
    }

    public static string KnownCategory(string? category)
    {
        var name = category?.Trim().ToLowerInvariant();
        return name is not null && InboxCategories.Contains(name) ? name : throw new ArgumentException("Unknown kind of activity.", nameof(category));
    }

    /// <summary>Replaces the everyday rules. A category that ever had one counts as answered, so removing its rule doesn't bring the suggestion back.</summary>
    public void SetEverydayRules(IEnumerable<EverydayRule> rules)
    {
        var list = rules.ToList();
        if (list.DistinctBy(r => r.Category).Count() != list.Count) throw new ArgumentException("A kind of activity has at most one everyday rule.", nameof(rules));
        EverydayRules = [.. list.OrderBy(r => InboxCategories.ToList().IndexOf(r.Category))];
        AnswerEveryday(list.Select(r => r.Category));
    }

    /// <summary>The answer to a suggested everyday rule: yes adds it (in place of one for the same category), no is remembered.</summary>
    public void AnswerEverydaySuggestion(EverydayRule rule, bool accept)
    {
        if (accept) SetEverydayRules([.. EverydayRules.Where(r => r.Category != rule.Category), rule]);
        else AnswerEveryday([rule.Category]);
    }

    /// <summary>Whether a rule for this category may still be suggested: nothing was decided about it, and activities are fetched.</summary>
    public bool CanSuggestEveryday(string category) =>
        InboxMode != InboxMode.Off && InboxCategories.Contains(category) && !Answered.Contains(category);

    private string[] Answered => EverydayAnswered.Split(',', StringSplitOptions.RemoveEmptyEntries);

    private void AnswerEveryday(IEnumerable<string> categories)
    {
        var answered = Answered.Union(categories).ToHashSet();
        EverydayAnswered = string.Join(',', InboxCategories.Where(answered.Contains));
    }

    /// <summary>
    /// The rule worth suggesting for a category, given how long (in minutes) each activity was that the person made everyday by hand:
    /// up to the longest of them, rounded up. Null when there are too few, or when it isn't a question (any more).
    /// </summary>
    public EverydayRule? SuggestEveryday(string category, IReadOnlyCollection<int> minutes)
    {
        if (minutes.Count < MinEverydayForSuggestion || !CanSuggestEveryday(category)) return null;
        var roundedUp = (minutes.Max() + SuggestedMinutesStep - 1) / SuggestedMinutesStep * SuggestedMinutesStep;
        return EverydayRule.Create(category, Math.Clamp(roundedUp, SuggestedMinutesStep, MaxInboxMinutes));
    }

    /// <summary>
    /// What a new activity is logged as by the person's rules; null when it waits in the inbox for them. An everyday rule goes first,
    /// but never over something already logged; then the <see cref="InboxMode.Auto"/> rules, which mind that only with <see cref="InboxReviewOverlaps"/>.
    /// </summary>
    /// <param name="everydayOn">The person has the everyday activity module on; off, no everyday rule runs.</param>
    /// <param name="overlaps">It overlaps something they logged. Only looked at when <see cref="OverlapMatters"/>.</param>
    public WorkoutKind? LogsAs(InboxActivity activity, bool everydayOn, bool overlaps)
    {
        if (overlaps && OverlapMatters(activity, everydayOn)) return null;
        if (everydayOn && IsEveryday(activity)) return WorkoutKind.Everyday;
        return AutoAccepts(activity) ? WorkoutKind.Workout : null;
    }

    /// <summary>Whether <see cref="LogsAs"/> depends on what else was logged around that time, so it has to be looked up.</summary>
    public bool OverlapMatters(InboxActivity activity, bool everydayOn) =>
        (everydayOn && IsEveryday(activity)) || (InboxReviewOverlaps && AutoAccepts(activity));

    private bool IsEveryday(InboxActivity activity) => InboxMode != InboxMode.Off && EverydayRules.Any(r => r.Matches(activity));

    /// <summary>Whether the <see cref="InboxMode.Auto"/> rules take this activity in without asking.</summary>
    private bool AutoAccepts(InboxActivity activity) =>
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
