using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.Mocks;

/// <summary>
/// A Google Health account in memory: data per day that the import reads back for any requested range, plus a
/// record of the calls that matter (refreshes, subscriptions, requested ranges).
/// </summary>
public sealed class FakeGoogleHealth : IGoogleHealthClient
{
    public const string HealthUserId = "hu-123";

    public List<GoogleStepsDay> Steps { get; } = [];
    public List<GoogleSleepRecord> Sleep { get; } = [];
    public List<GoogleDailyValue> RestingHr { get; } = [];
    public List<GoogleDailyValue> Hrv { get; } = [];
    public List<GoogleHeartRateSample> HeartRate { get; } = [];
    public List<GoogleDailyValue> OxygenSaturation { get; } = [];
    public List<GoogleDailyValue> RespiratoryRate { get; } = [];
    public List<GoogleDailyValue> Vo2Max { get; } = [];
    public List<GoogleWeightSample> Weights { get; } = [];
    public List<GoogleBodyFatSample> BodyFat { get; } = [];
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

    public FakeGoogleHealth() => GrantedScopes = RequiredScopes;

    public IReadOnlyList<string> RequiredScopes { get; } = ["activity", "sleep", "metrics"];

    public string BuildAuthUrl(string state) => $"https://accounts.example/auth?state={state}";

    public Task<GoogleHealthTokens> ExchangeCode(string code, CancellationToken ct = default) =>
        Task.FromResult(new GoogleHealthTokens("access-1", "refresh-1", DateTime.UtcNow.AddHours(1), GrantedScopes));

    public Task<GoogleHealthTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default)
    {
        Refreshes++;
        return Task.FromResult(RefreshFails ? null : new GoogleHealthTokens($"access-r{Refreshes}", null, DateTime.UtcNow.AddHours(1), GrantedScopes));
    }

    public Task<string> GetHealthUserId(string accessToken, CancellationToken ct = default) => Task.FromResult(HealthUserId);

    public Task<IReadOnlyList<GoogleStepsDay>> GetDailySteps(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        AccessTokensUsed.Add(accessToken);
        StepRanges.Add((from, to));
        return Task.FromResult<IReadOnlyList<GoogleStepsDay>>([.. Steps.Where(s => s.Date >= from && s.Date < to)]);
    }

    public Task<IReadOnlyList<GoogleSleepRecord>> GetSleep(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<GoogleSleepRecord>>([.. Sleep.Where(s => s.End >= from && s.End < to)]);

    public Task<IReadOnlyList<GoogleDailyValue>> GetDailyRestingHeartRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        HeartFails
            ? throw new GoogleHealthApiException("Google Health daily-resting-heart-rate request failed with 400.")
            : Task.FromResult<IReadOnlyList<GoogleDailyValue>>([.. RestingHr.Where(v => v.Date >= from && v.Date < to)]);

    public Task<IReadOnlyList<GoogleDailyValue>> GetDailyHrv(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<GoogleDailyValue>>([.. Hrv.Where(v => v.Date >= from && v.Date < to)]);

    private Task<IReadOnlyList<GoogleDailyValue>> Daily(List<GoogleDailyValue> source, DateOnly from, DateOnly to) =>
        ExtrasFail
            ? throw new GoogleHealthApiException("Google Health request failed with 400.")
            : Task.FromResult<IReadOnlyList<GoogleDailyValue>>([.. source.Where(v => v.Date >= from && v.Date < to)]);

    public Task<IReadOnlyList<GoogleDailyValue>> GetDailyOxygenSaturation(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(OxygenSaturation, from, to);
    public Task<IReadOnlyList<GoogleDailyValue>> GetDailyRespiratoryRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(RespiratoryRate, from, to);
    public Task<IReadOnlyList<GoogleDailyValue>> GetDailyVo2Max(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) => Daily(Vo2Max, from, to);

    public Task<IReadOnlyList<GoogleWeightSample>> GetWeights(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        ExtrasFail
            ? throw new GoogleHealthApiException("Google Health weight request failed with 400.")
            : Task.FromResult<IReadOnlyList<GoogleWeightSample>>([.. Weights.Where(w => w.Time >= from && w.Time < to)]);

    public Task<IReadOnlyList<GoogleBodyFatSample>> GetBodyFat(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<GoogleBodyFatSample>>([.. BodyFat.Where(b => b.Time >= from && b.Time < to)]);

    public Task<IReadOnlyList<GoogleHeartRateSample>> GetHeartRate(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        if (HeartRateFails) throw new GoogleHealthApiException("Google Health heart-rate request failed with 500.");
        HeartRateRanges.Add((from, to));
        return Task.FromResult<IReadOnlyList<GoogleHeartRateSample>>([.. HeartRate.Where(s => s.Time >= from && s.Time < to)]);
    }

    public Task<IReadOnlyList<GoogleExerciseSession>> GetExercises(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        ExerciseRanges.Add((from, to));
        if (ExercisesFail) throw new GoogleHealthApiException("Google Health exercise request failed with 400.");
        return Task.FromResult<IReadOnlyList<GoogleExerciseSession>>([.. Exercises]);
    }

    public Task<string?> Subscribe(string healthUserId, string subscriptionId, CancellationToken ct = default)
    {
        if (!WebhooksEnabled) return Task.FromResult<string?>(null);
        Subscribed.Add((healthUserId, subscriptionId));
        return Task.FromResult<string?>(subscriptionId);
    }

    public Task Unsubscribe(string subscriptionId, CancellationToken ct = default)
    {
        if (UnsubscribeFails) throw new GoogleHealthApiException("Google Health unsubscribe request failed with 503.");
        Unsubscribed.Add(subscriptionId);
        return Task.CompletedTask;
    }

    /// <summary>One night per day for the last <paramref name="days"/> days, plus steps, resting HR and HRV.</summary>
    public FakeGoogleHealth WithDays(int days, DateOnly today)
    {
        for (var i = 0; i < days; i++)
        {
            var date = today.AddDays(-i);
            Steps.Add(new GoogleStepsDay(date, 8000 + i));
            RestingHr.Add(new GoogleDailyValue(date, 50 + i % 5));
            Hrv.Add(new GoogleDailyValue(date, 60 + i % 7));
            var wake = new DateTimeOffset(date.Year, date.Month, date.Day, 7, 0, 0, TimeSpan.FromHours(1));
            Sleep.Add(new GoogleSleepRecord($"night-{date:yyyyMMdd}", wake.AddHours(-8), wake,
            [
                new GoogleSleepStage("LIGHT", wake.AddHours(-8), wake.AddHours(-4)),
                new GoogleSleepStage("DEEP", wake.AddHours(-4), wake.AddHours(-3)),
                new GoogleSleepStage("REM", wake.AddHours(-3), wake.AddHours(-1)),
                new GoogleSleepStage("AWAKE", wake.AddHours(-1), wake),
            ]));
        }
        return this;
    }
}
