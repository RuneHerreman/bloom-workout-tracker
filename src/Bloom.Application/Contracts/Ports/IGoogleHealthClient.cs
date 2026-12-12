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

/// <summary>One weigh-in; <paramref name="Time"/> carries the person's UTC offset, so its date is the local day.</summary>
public sealed record GoogleWeightSample(DateTimeOffset Time, decimal Kg);

/// <summary>One body fat reading (percent), timed like <see cref="GoogleWeightSample"/>.</summary>
public sealed record GoogleBodyFatSample(DateTimeOffset Time, decimal Percent);

/// <summary>One heart-rate sample (beats per minute) at a moment.</summary>
public sealed record GoogleHeartRateSample(DateTimeOffset Time, int Bpm);

/// <summary>
/// A workout (exercise session) Google Health recorded, as an activity in Bloom's terms plus what the watch measured.
/// </summary>
/// <param name="Activity">Its id is the data point's id; <c>Exercise</c> is the catalog exercise Google's type maps to.</param>
/// <param name="Category">A coarse kind: running, cycling, walking, swimming, strength or other.</param>
public sealed record GoogleExerciseSession(SourceActivity Activity, string Category, int? AvgHeartRate, int? Kcal);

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

    /// <summary>Daily blood oxygen average (percent) for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleDailyValue>> GetDailyOxygenSaturation(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily respiratory rate (breaths per minute) for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleDailyValue>> GetDailyRespiratoryRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily VO2 max estimate (ml/kg/min) for local dates in [from, to).</summary>
    Task<IReadOnlyList<GoogleDailyValue>> GetDailyVo2Max(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Weigh-ins taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<GoogleWeightSample>> GetWeights(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);
    /// <summary>Body fat readings taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<GoogleBodyFatSample>> GetBodyFat(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);

    /// <summary>Heart-rate samples (a few seconds apart) taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<GoogleHeartRateSample>> GetHeartRate(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);

    /// <summary>Workouts that started on local dates in [from, to), newest first.</summary>
    Task<IReadOnlyList<GoogleExerciseSession>> GetExercises(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);

    /// <summary>
    /// Subscribes this person to webhook notifications for the data types Bloom reads. Returns the subscription id,
    /// or null when webhooks are switched off for this instance (the daily sync then does the work).
    /// </summary>
    Task<string?> Subscribe(string healthUserId, string subscriptionId, CancellationToken ct = default);
    /// <summary>Removes a subscription; one that is already gone is fine.</summary>
    Task Unsubscribe(string subscriptionId, CancellationToken ct = default);
}
