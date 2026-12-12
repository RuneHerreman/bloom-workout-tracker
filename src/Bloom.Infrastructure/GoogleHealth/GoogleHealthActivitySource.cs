using System.Runtime.CompilerServices;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// Google Health as one more <see cref="IActivitySource"/>: the workouts a watch recorded. It shares the OAuth connection
/// with the health-data reads (<see cref="IGoogleHealthClient"/>) and adds nothing of its own to the domain.
/// </summary>
public sealed class GoogleHealthActivitySource(IGoogleHealthClient client) : IActivitySource
{
    /// <summary>How far back a first sync looks, and the longest window one request covers.</summary>
    public const int BackfillDays = 90;
    /// <summary>A watch uploads late: every sync re-reads this many days before the newest workout it has seen.</summary>
    public const int OverlapDays = 3;

    public string Name => GoogleHealthSource.Name;
    public bool PushesActivities => true;

    /// <summary>Workouts are health data here: the Health data module gates them (cardio kinds also need the Cardio module).</summary>
    public bool IsEnabledFor(UserPreferences preferences) => preferences.HealthDataModule;

    public string BuildAuthUrl(string state) => client.BuildAuthUrl(state);

    public async Task<ActivitySourceAccount> ExchangeCode(string code, CancellationToken ct = default)
    {
        var tokens = await client.ExchangeCode(code, ct);
        if (client.RequiredScopes.Except(tokens.GrantedScopes).Any())
            throw new GoogleHealthApiException("Google Health did not grant every permission Bloom asks for.");
        var id = await client.GetHealthUserId(tokens.AccessToken, ct);
        return new ActivitySourceAccount(id, GoogleHealthSource.AccountName,
            new ActivitySourceTokens(tokens.AccessToken, tokens.RefreshToken ?? throw new GoogleHealthApiException("Google sent no refresh token."), tokens.ExpiresAt));
    }

    public async Task<ActivitySourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default)
    {
        var refreshed = await client.TryRefreshToken(refreshToken, ct);
        // Google usually doesn't send a new refresh token on a refresh: the one we have stays valid.
        return refreshed is null ? null : new ActivitySourceTokens(refreshed.AccessToken, refreshed.RefreshToken ?? refreshToken, refreshed.ExpiresAt);
    }

    public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var earliest = today.AddDays(-BackfillDays);
        var from = since is { } s ? DateOnly.FromDateTime(s).AddDays(-OverlapDays) : earliest;
        if (from < earliest) from = earliest;
        // Google filters by the local start date; tomorrow's end bound covers every time zone.
        yield return await Sessions(accessToken, from, today.AddDays(2), ct);
    }

    public async Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return (await Sessions(accessToken, today.AddDays(-BackfillDays), today.AddDays(2), ct)).FirstOrDefault(a => a.Id == activityId);
    }

    /// <summary>Workouts carry no GPS track in what Bloom reads from Google.</summary>
    public Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<ActivityTrackPoint>>([]);

    private async Task<IReadOnlyList<SourceActivity>> Sessions(string accessToken, DateOnly from, DateOnly to, CancellationToken ct) =>
        [.. (await client.GetExercises(accessToken, from, to, ct))
            .Select(s => s.Activity with { Category = s.Category, AvgHeartRate = s.AvgHeartRate, Kcal = s.Kcal })];
}
