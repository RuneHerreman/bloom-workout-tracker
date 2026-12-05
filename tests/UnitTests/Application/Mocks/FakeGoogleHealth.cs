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

    public IReadOnlyList<string> GrantedScopes { get; set; }
    public bool WebhooksEnabled { get; set; } = true;
    public bool RefreshFails { get; set; }
    public bool UnsubscribeFails { get; set; }
    public bool HeartFails { get; set; }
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
