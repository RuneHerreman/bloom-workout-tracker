using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Infrastructure.GoogleHealth;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>
/// A Google Health account in memory: data per day that the import reads back for any requested range, plus a
/// record of the calls that matter (refreshes, subscriptions, requested ranges).
/// </summary>
public sealed class FakeGoogleHealth : IHealthDataSource, IGoogleExerciseReader
{
    public string Name => GoogleHealthApiClient.SourceName;
    public string DisplayName => "Google Health";
    public HealthDataSource Origin => HealthDataSource.GoogleHealth;

    public const string HealthUserId = "hu-123";
    public const string SourceKey = GoogleHealthApiClient.SourceName;

    public List<StepsDay> Steps { get; } = [];
    public List<ActiveMinutesDay> ActiveMinutes { get; } = [];
    public List<SleepRecord> Sleep { get; } = [];
    public List<DailyHealthValue> RestingHr { get; } = [];
    public List<DailyHealthValue> Hrv { get; } = [];
    public List<HeartRateSample> HeartRate { get; } = [];
    public List<DailyHealthValue> OxygenSaturation { get; } = [];
    public List<DailyHealthValue> RespiratoryRate { get; } = [];
    public List<DailyHealthValue> Vo2Max { get; } = [];
    public List<WeightSample> Weights { get; } = [];
    public List<BodyFatSample> BodyFat { get; } = [];
    /// <summary>The extra data types fail with a 400, as an API that disagrees with Bloom's reading of it would.</summary>
    public bool ExtrasFail { get; set; }
    public List<(DateTimeOffset From, DateTimeOffset To)> HeartRateRanges { get; } = [];

    public IReadOnlyList<string> GrantedScopes { get; set; }
    public bool WebhooksEnabled { get; set; } = true;
    public bool RefreshFails { get; set; }
    public bool UnsubscribeFails { get; set; }
    public bool HeartFails { get; set; }
    public bool HeartRateFails { get; set; }
    public List<GoogleExerciseSession> Exercises { get; } = [];
    public bool ExercisesFail { get; set; }
    public List<(DateOnly From, DateOnly To)> ExerciseRanges { get; } = [];
    public int Refreshes { get; private set; }
    public List<string> AccessTokensUsed { get; } = [];
    public List<(string HealthUserId, string SubscriptionId)> Subscribed { get; } = [];
    public List<string> Unsubscribed { get; } = [];
    public List<(DateOnly From, DateOnly To)> StepRanges { get; } = [];
    public List<(DateOnly From, DateOnly To)> ActiveMinuteRanges { get; } = [];

    public FakeGoogleHealth() => GrantedScopes = RequiredScopes;

    public IReadOnlyList<string> RequiredScopes { get; } = ["activity", "sleep", "metrics"];

    public string BuildAuthUrl(string state) => $"https://accounts.example/auth?state={state}";

    public Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default) =>
        Task.FromResult(new SourceAccount(HealthUserId, "Google Health",
            new SourceTokens("access-1", "refresh-1", DateTime.UtcNow.AddHours(1)), MissingPermissions: RequiredScopes.Except(GrantedScopes).Any()));

    public Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default)
    {
        Refreshes++;
        return Task.FromResult(RefreshFails ? null : new SourceTokens($"access-r{Refreshes}", refreshToken, DateTime.UtcNow.AddHours(1)));
    }

    public Task<IReadOnlyList<StepsDay>> GetDailySteps(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        AccessTokensUsed.Add(accessToken);
        StepRanges.Add((from, to));
        return Task.FromResult<IReadOnlyList<StepsDay>>([.. Steps.Where(s => s.Date >= from && s.Date < to)]);
    }

    public Task<IReadOnlyList<ActiveMinutesDay>> GetDailyActiveMinutes(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        ActiveMinuteRanges.Add((from, to));
        if (ExtrasFail) throw new HealthSourceApiException("Google Health active-minutes roll-up request failed with 400.");
        return Task.FromResult<IReadOnlyList<ActiveMinutesDay>>([.. ActiveMinutes.Where(m => m.Date >= from && m.Date < to)]);
    }

    public Task<IReadOnlyList<SleepRecord>> GetSleep(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<SleepRecord>>([.. Sleep.Where(s => s.End >= from && s.End < to)]);

    public Task<IReadOnlyList<DailyHealthValue>> GetDailyRestingHeartRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        HeartFails
            ? throw new HealthSourceApiException("Google Health daily-resting-heart-rate request failed with 400.")
            : Task.FromResult<IReadOnlyList<DailyHealthValue>>([.. RestingHr.Where(v => v.Date >= from && v.Date < to)]);

    public Task<IReadOnlyList<DailyHealthValue>> GetDailyHrv(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<DailyHealthValue>>([.. Hrv.Where(v => v.Date >= from && v.Date < to)]);

    private Task<IReadOnlyList<DailyHealthValue>> Daily(List<DailyHealthValue> source, DateOnly from, DateOnly to) =>
        ExtrasFail
            ? throw new HealthSourceApiException("Google Health request failed with 400.")
            : Task.FromResult<IReadOnlyList<DailyHealthValue>>([.. source.Where(v => v.Date >= from && v.Date < to)]);

    public Task<IReadOnlyList<DailyHealthValue>> GetDailyOxygenSaturation(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(OxygenSaturation, from, to);
    public Task<IReadOnlyList<DailyHealthValue>> GetDailyRespiratoryRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(RespiratoryRate, from, to);
    public Task<IReadOnlyList<DailyHealthValue>> GetDailyVo2Max(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(Vo2Max, from, to);

    public Task<IReadOnlyList<WeightSample>> GetWeights(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        ExtrasFail
            ? throw new HealthSourceApiException("Google Health weight request failed with 400.")
            : Task.FromResult<IReadOnlyList<WeightSample>>([.. Weights.Where(w => w.Time >= from && w.Time < to)]);

    public Task<IReadOnlyList<BodyFatSample>> GetBodyFat(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<BodyFatSample>>([.. BodyFat.Where(b => b.Time >= from && b.Time < to)]);

    public List<NutritionRecord> Nutrition { get; } = [];
    /// <summary>The person didn't grant nutrition access (a connection made before Bloom read food).</summary>
    public bool NutritionFails { get; set; }

    public Task<IReadOnlyList<NutritionRecord>> GetNutrition(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        if (NutritionFails) throw new HealthSourceApiException("Google Health nutrition-log request failed with 403.");
        return Task.FromResult<IReadOnlyList<NutritionRecord>>([.. Nutrition.Where(r => r.Time >= from && r.Time < to)]);
    }

    public Task<IReadOnlyList<HeartRateSample>> GetHeartRate(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        if (HeartRateFails) throw new HealthSourceApiException("Google Health heart-rate request failed with 500.");
        HeartRateRanges.Add((from, to));
        return Task.FromResult<IReadOnlyList<HeartRateSample>>([.. HeartRate.Where(s => s.Time >= from && s.Time < to)]);
    }

    public Task<IReadOnlyList<GoogleExerciseSession>> GetExercises(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        ExerciseRanges.Add((from, to));
        if (ExercisesFail) throw new HealthSourceApiException("Google Health exercise request failed with 400.");
        return Task.FromResult<IReadOnlyList<GoogleExerciseSession>>([.. Exercises]);
    }

    public Task<string?> Subscribe(string externalAccountId, string subscriptionId, CancellationToken ct = default)
    {
        if (!WebhooksEnabled) return Task.FromResult<string?>(null);
        Subscribed.Add((externalAccountId, subscriptionId));
        return Task.FromResult<string?>(subscriptionId);
    }

    public Task Unsubscribe(string subscriptionId, CancellationToken ct = default)
    {
        if (UnsubscribeFails) throw new HealthSourceApiException("Google Health unsubscribe request failed with 503.");
        Unsubscribed.Add(subscriptionId);
        return Task.CompletedTask;
    }

    /// <summary>One night per day for the last <paramref name="days"/> days, plus steps, resting HR and HRV.</summary>
    public FakeGoogleHealth WithDays(int days, DateOnly today)
    {
        for (var i = 0; i < days; i++)
        {
            var date = today.AddDays(-i);
            Steps.Add(new StepsDay(date, 8000 + i));
            RestingHr.Add(new DailyHealthValue(date, 50 + i % 5));
            Hrv.Add(new DailyHealthValue(date, 60 + i % 7));
            var wake = new DateTimeOffset(date.Year, date.Month, date.Day, 7, 0, 0, TimeSpan.FromHours(1));
            Sleep.Add(new SleepRecord($"night-{date:yyyyMMdd}", wake.AddHours(-8), wake,
            [
                new SleepStage("LIGHT", wake.AddHours(-8), wake.AddHours(-4)),
                new SleepStage("DEEP", wake.AddHours(-4), wake.AddHours(-3)),
                new SleepStage("REM", wake.AddHours(-3), wake.AddHours(-1)),
                new SleepStage("AWAKE", wake.AddHours(-1), wake),
            ]));
        }
        return this;
    }
}
