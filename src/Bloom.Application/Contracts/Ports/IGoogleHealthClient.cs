namespace Bloom.Application.Contracts.Ports;

/// <param name="RefreshToken">Null when Google didn't send one (it usually doesn't on a refresh).</param>
/// <param name="GrantedScopes">What the person actually ticked on Google's consent screen.</param>
public sealed record GoogleHealthTokens(string AccessToken, string? RefreshToken, DateTime ExpiresAt, IReadOnlyList<string> GrantedScopes);

/// <summary>Steps for one local calendar day.</summary>
public sealed record GoogleStepsDay(DateOnly Date, long Steps);

/// <param name="Type">AWAKE, LIGHT, DEEP, REM, ASLEEP, RESTLESS.</param>
public sealed record GoogleSleepStage(string Type, DateTimeOffset Start, DateTimeOffset End);

/// <summary>One sleep as Google Health stores it; times carry the person's UTC offset.</summary>
/// <param name="Id">The data point's id, stable across edits: the import key.</param>
public sealed record GoogleSleepRecord(string Id, DateTimeOffset Start, DateTimeOffset End, IReadOnlyList<GoogleSleepStage> Stages);

/// <summary>A once-a-day value (resting heart rate in bpm, HRV in ms) for a local calendar day.</summary>
public sealed record GoogleDailyValue(DateOnly Date, decimal Value);

/// <summary>The Google Health API, in the terms the use cases need. The adapter handles paging and window limits.</summary>
public interface IGoogleHealthClient
{
    /// <summary>The read scopes Bloom asks for; connecting without all of them is refused.</summary>
    IReadOnlyList<string> RequiredScopes { get; }

    string BuildAuthUrl(string state);
    Task<GoogleHealthTokens> ExchangeCode(string code, CancellationToken ct = default);
    /// <summary>Null when Google refused the refresh token (revoked, or expired in testing mode).</summary>
    Task<GoogleHealthTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default);
    /// <summary>The person's <c>healthUserId</c>; fails when they haven't linked Google Health to their account.</summary>
    Task<string> GetHealthUserId(string accessToken, CancellationToken ct = default);

    /// <summary>Daily step totals for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleStepsDay>> GetDailySteps(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Sleeps that ended in [from, to).</summary>
    Task<IReadOnlyList<GoogleSleepRecord>> GetSleep(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);
    /// <summary>Daily resting heart rate for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleDailyValue>> GetDailyRestingHeartRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily HRV (RMSSD, ms) for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleDailyValue>> GetDailyHrv(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);

    /// <summary>
    /// Subscribes this person to webhook notifications for the data types Bloom reads. Returns the subscription id,
    /// or null when webhooks are switched off for this instance (the daily sync then does the work).
    /// </summary>
    Task<string?> Subscribe(string healthUserId, string subscriptionId, CancellationToken ct = default);
    /// <summary>Removes a subscription; one that is already gone is fine.</summary>
    Task Unsubscribe(string subscriptionId, CancellationToken ct = default);
}
