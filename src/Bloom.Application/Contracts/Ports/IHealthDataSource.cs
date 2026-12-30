using Bloom.Domain.Health;

namespace Bloom.Application.Contracts.Ports;

/// <summary>Which kinds of data an import covers.</summary>
[Flags]
public enum HealthData
{
    None = 0,
    /// <summary>Steps and active minutes: one record per day, so always fetched together.</summary>
    Steps = 1,
    Sleep = 2,
    /// <summary>Resting heart rate and HRV: one record per day, so always fetched together.</summary>
    Heart = 4,
    /// <summary>Weigh-ins and body fat, into the body log.</summary>
    Body = 8,
    /// <summary>Workouts, which the source's activity side brings into the inbox.</summary>
    Exercise = 16,
    /// <summary>Food another app logged (MacroFactor through Health Connect), into the food log as imported entries.</summary>
    Nutrition = 64,
    All = Steps | Sleep | Heart | Body | Exercise | Nutrition,
    /// <summary>A stretch of old raw heart-rate samples; only Bloom queues it, after a first import.</summary>
    HeartRateHistory = 32,
}

/// <summary>
/// A source told Bloom this person's data changed between these local dates (a webhook). It only says what to re-fetch;
/// the content always comes from the source.
/// </summary>
/// <param name="Source">The source's key (<see cref="IHealthDataSource.Name"/>).</param>
/// <param name="ExternalAccountId">Whose data, as the source names the account.</param>
/// <param name="Deleted">A record was removed; for a sleep, <paramref name="RecordId"/> says which.</param>
/// <param name="DataType">The source's own name for the data type, for the log.</param>
public sealed record HealthChange(string Source, string ExternalAccountId, HealthData Data, bool Deleted, string? RecordId, DateOnly From, DateOnly To, string DataType);


/// <param name="RefreshToken">Null when Google didn't send one (it usually doesn't on a refresh).</param>
/// <param name="GrantedScopes">What the person actually ticked on Google's consent screen.</param>
/// <summary>Steps for one local calendar day.</summary>
public sealed record StepsDay(DateOnly Date, long Steps);

/// <summary>Minutes of light, moderate and vigorous movement for one local calendar day.</summary>
public sealed record ActiveMinutesDay(DateOnly Date, int Light, int Moderate, int Vigorous);

/// <param name="Type">AWAKE, LIGHT, DEEP, REM, ASLEEP, RESTLESS.</param>
public sealed record SleepStage(string Type, DateTimeOffset Start, DateTimeOffset End);

/// <summary>One sleep as Google Health stores it; times carry the person's UTC offset.</summary>
/// <param name="Id">The data point's id, stable across edits: the import key.</param>
public sealed record SleepRecord(string Id, DateTimeOffset Start, DateTimeOffset End, IReadOnlyList<SleepStage> Stages);

/// <summary>A once-a-day value (resting heart rate in bpm, HRV in ms) for a local calendar day.</summary>
public sealed record DailyHealthValue(DateOnly Date, decimal Value);

/// <summary>One weigh-in; <paramref name="Time"/> carries the person's UTC offset, so its date is the local day.</summary>
public sealed record WeightSample(DateTimeOffset Time, decimal Kg);

/// <summary>One body fat reading (percent), timed like <see cref="WeightSample"/>.</summary>
public sealed record BodyFatSample(DateTimeOffset Time, decimal Percent);

/// <summary>
/// One food as another app logged it (a source's nutrition log): when, what, and what it held. Nutrients beyond the
/// big four are by Bloom's catalog key in the catalog's unit (<c>NutrientCatalog</c>).
/// </summary>
/// <param name="Id">The record's id at the source, stable across edits.</param>
/// <param name="Time">When it was eaten, with the person's UTC offset, so its date is the local day.</param>
/// <param name="Name">The food's name, when the source has one.</param>
/// <param name="ServingName">The unit as logged ("cup"), with <paramref name="ServingCount"/>, when the source says.</param>
public sealed record NutritionRecord(
    string Id, DateTimeOffset Time, string? Name, string? ServingName, decimal? ServingCount,
    decimal Kcal, decimal? ProteinG, decimal? CarbsG, decimal? FatG, decimal? FibreG, IReadOnlyDictionary<string, decimal> Other);

/// <summary>One heart-rate sample (beats per minute) at a moment.</summary>
public sealed record HeartRateSample(DateTimeOffset Time, int Bpm);

/// <summary>
/// An app that delivers health data (steps, sleep, heart metrics, weight), connected over OAuth: Google Health, and later
/// Garmin, Oura and the like. The use cases in <c>Application/HealthSources</c> work the same for all of them; adapters
/// handle paging and window limits. A source that also records workouts implements <see cref="IActivitySource"/> too.
/// </summary>
public interface IHealthDataSource
{
    /// <summary>Stable key ("google-health"): names the connection and the webhook route.</summary>
    string Name { get; }
    /// <summary>What the person sees ("Google Health").</summary>
    string DisplayName { get; }
    /// <summary>Where the records it brings are stored as coming from.</summary>
    HealthDataSource Origin { get; }

    string BuildAuthUrl(string state);
    /// <summary>Links the account; <see cref="SourceAccount.MissingPermissions"/> when the person unticked something Bloom needs (nothing else is read then).</summary>
    Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default);
    /// <summary>New tokens, or null when the app refuses the refresh token (reconnecting is the only fix). Anything else that
    /// goes wrong throws.</summary>
    Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default);

    /// <summary>Daily step totals for local dates in [from, to).</summary>
    Task<IReadOnlyList<StepsDay>> GetDailySteps(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily active minutes per intensity for local dates in [from, to); a day the source has none of is left out.</summary>
    Task<IReadOnlyList<ActiveMinutesDay>> GetDailyActiveMinutes(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Sleeps that ended in [from, to).</summary>
    Task<IReadOnlyList<SleepRecord>> GetSleep(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);
    /// <summary>Daily resting heart rate for local dates in [from, to).</summary>
    Task<IReadOnlyList<DailyHealthValue>> GetDailyRestingHeartRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily HRV (RMSSD, ms) for local dates in [from, to).</summary>
    Task<IReadOnlyList<DailyHealthValue>> GetDailyHrv(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);

    /// <summary>Daily blood oxygen average (percent) for local dates in [from, to).</summary>
    Task<IReadOnlyList<DailyHealthValue>> GetDailyOxygenSaturation(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily respiratory rate (breaths per minute) for local dates in [from, to).</summary>
    Task<IReadOnlyList<DailyHealthValue>> GetDailyRespiratoryRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Daily VO2 max estimate (ml/kg/min) for local dates in [from, to).</summary>
    Task<IReadOnlyList<DailyHealthValue>> GetDailyVo2Max(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
    /// <summary>Weigh-ins taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<WeightSample>> GetWeights(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);
    /// <summary>Body fat readings taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<BodyFatSample>> GetBodyFat(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);

    /// <summary>Heart-rate samples (a few seconds apart) taken in [from, to), oldest first.</summary>
    Task<IReadOnlyList<HeartRateSample>> GetHeartRate(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);

    /// <summary>
    /// Foods logged (by any app writing to the source) that were eaten in [from, to). Throws
    /// <c>HealthSourceApiException</c> when the person didn't grant nutrition access; the import then skips food.
    /// </summary>
    Task<IReadOnlyList<NutritionRecord>> GetNutrition(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default);

    /// <summary>
    /// Subscribes this person to webhook notifications for the data Bloom reads. Returns the subscription id,
    /// or null when webhooks are switched off for this instance (the daily sync then does the work).
    /// </summary>
    Task<string?> Subscribe(string externalAccountId, string subscriptionId, CancellationToken ct = default);
    /// <summary>Removes a subscription; one that is already gone is fine.</summary>
    Task Unsubscribe(string subscriptionId, CancellationToken ct = default);
}
