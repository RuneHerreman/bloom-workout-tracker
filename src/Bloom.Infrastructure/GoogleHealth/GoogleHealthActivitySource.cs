using System.Runtime.CompilerServices;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// Google Health as one more <see cref="IActivitySource"/>: the workouts a watch recorded. It shares the OAuth connection
/// with the health-data reads (<see cref="IHealthDataSource"/>) and adds nothing of its own to the domain.
/// </summary>
public sealed class GoogleHealthActivitySource(IHealthDataSource client, IGoogleExerciseReader exercises) : IActivitySource
{
    /// <summary>How far back a lookup of one workout goes; a first sync reads the whole history.</summary>
    public const int BackfillDays = 90;
    /// <summary>A watch uploads late: every sync re-reads this many days before the newest workout it has seen.</summary>
    public const int OverlapDays = 3;

    public string DisplayName => client.DisplayName;
    public string Name => GoogleHealthApiClient.SourceName;
    /// <summary>Google pushes per person: a connection with a webhook subscription counts as pushed (<c>SyncActivities.Due</c>).</summary>
    public bool PushesActivities => false;

    /// <summary>Workouts are health data here: the Health data module gates them (cardio kinds also need the Cardio module).</summary>
    public bool IsEnabledFor(UserPreferences preferences) => preferences.HealthDataModule;

    public string? CategoryOf(string exercise) => GoogleExerciseTypes.CategoryOfExercise(exercise);

    public string BuildAuthUrl(string state) => client.BuildAuthUrl(state);

    public Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default) => client.ExchangeCode(code, ct);

    public Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => client.TryRefreshToken(refreshToken, ct);

    public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var from = since is { } s ? DateOnly.FromDateTime(s).AddDays(-OverlapDays) : HealthDataImporter.HistoryStart;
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
        [.. (await exercises.GetExercises(accessToken, from, to, ct))
            .Select(s => s.Activity with { Category = s.Category, AvgHeartRate = s.AvgHeartRate, Kcal = s.Kcal })];
}
