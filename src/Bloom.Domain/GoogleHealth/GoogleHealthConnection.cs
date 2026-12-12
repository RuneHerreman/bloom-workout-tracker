using Bloom.Domain.ActivitySources;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.GoogleHealth;

public readonly record struct GoogleHealthConnectionId(Guid Value) : IEntityId;

/// <summary>What happens to workouts (exercise sessions) Google Health reports.</summary>
public enum GoogleExerciseMode
{
    /// <summary>They wait in the inbox until the person accepts or dismisses them.</summary>
    Inbox,
    /// <summary>Those matching the person's rules become workouts at once; the rest wait in the inbox.</summary>
    Auto,
    /// <summary>Not fetched at all.</summary>
    Off,
}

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

    /// <summary>The kinds of session a rule can pick (see <see cref="InboxActivity.Category"/>).</summary>
    public static readonly IReadOnlyList<string> ExerciseCategories = ["running", "cycling", "walking", "swimming", "strength", "other"];
    public const int MaxExerciseMinutes = 600;

    public GoogleExerciseMode ExerciseMode { get; private set; } = GoogleExerciseMode.Inbox;
    /// <summary>With <see cref="GoogleExerciseMode.Auto"/>: sessions shorter than this wait in the inbox.</summary>
    public int ExerciseMinMinutes { get; private set; } = 20;
    /// <summary>With <see cref="GoogleExerciseMode.Auto"/>: only these kinds are accepted at once; empty means every kind. Comma separated.</summary>
    public string ExerciseCategoryRules { get; private set; } = string.Empty;

    public IReadOnlyList<string> ExerciseCategoryList =>
        ExerciseCategoryRules.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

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

    public void SetExerciseRules(GoogleExerciseMode mode, int minMinutes, IEnumerable<string> categories)
    {
        if (minMinutes is < 0 or > MaxExerciseMinutes) throw new ArgumentOutOfRangeException(nameof(minMinutes), $"Minutes must be between 0 and {MaxExerciseMinutes}.");
        var wanted = categories.Select(c => c.Trim().ToLowerInvariant()).Distinct().ToList();
        if (wanted.Any(c => !ExerciseCategories.Contains(c))) throw new ArgumentException("Unknown kind of session.", nameof(categories));
        ExerciseMode = mode;
        ExerciseMinMinutes = minMinutes;
        ExerciseCategoryRules = string.Join(',', ExerciseCategories.Where(wanted.Contains));
    }

    /// <summary>Whether the rules take this session in without asking.</summary>
    public bool AutoAccepts(InboxActivity activity) =>
        ExerciseMode == GoogleExerciseMode.Auto
        && activity.DurationMinutes >= ExerciseMinMinutes
        && (ExerciseCategoryList.Count == 0 || ExerciseCategoryList.Contains(activity.Category));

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
