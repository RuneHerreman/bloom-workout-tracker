using System.Security.Cryptography;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Strava;

namespace UnitTests.Application.Mocks;

/// <summary>Strava as a dictionary of activities; counts how often each one is fetched.</summary>
public sealed class FakeStravaClient : IStravaClient
{
    private readonly Dictionary<long, StravaActivityResult> _activities = new();
    private readonly List<long> _fetches = [];

    public IReadOnlyList<long> Fetches
    {
        get { lock (_fetches) return [.. _fetches]; }
    }

    public int FetchCount(long activityId) => Fetches.Count(id => id == activityId);

    public void Has(StravaActivityResult activity) => _activities[activity.Id] = activity;

    public Task<StravaActivityResult?> GetActivity(string accessToken, long activityId, CancellationToken ct = default)
    {
        lock (_fetches) _fetches.Add(activityId);
        return Task.FromResult(_activities.GetValueOrDefault(activityId));
    }

    public string BuildAuthUrl(string state) => "https://strava.test/authorize";
    public Task<StravaTokenExchangeResult> ExchangeCode(string code, CancellationToken ct = default) => throw new NotSupportedException();
    public Task<StravaTokenRefreshResult?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => Task.FromResult<StravaTokenRefreshResult?>(null);
    public Task<List<StravaActivityResult>> GetActivities(string accessToken, int page, int perPage = 100, long? after = null, CancellationToken ct = default) => Task.FromResult(new List<StravaActivityResult>());
    public Task<StravaActivityStreamsResult?> GetActivityStreams(string accessToken, long activityId, CancellationToken ct = default) => Task.FromResult<StravaActivityStreamsResult?>(null);
}

/// <summary>Maps an activity to one cardio workout whose exercise depends on the sport type, so type changes are visible.</summary>
public sealed class FakeStravaActivityMapper : IStravaActivityMapper
{
    public static Guid ExerciseFor(string sportType) => new(SHA256.HashData(Encoding.UTF8.GetBytes(sportType)).AsSpan(0, 16));

    public Task<CreateLoggedWorkoutInput?> Map(StravaActivityResult activity, StravaActivityStreamsResult? streams, CancellationToken ct = default) =>
        Task.FromResult<CreateLoggedWorkoutInput?>(new CreateLoggedWorkoutInput(
            activity.Name,
            [new LoggedExerciseInput(ExerciseFor(activity.SportType), 0,
                [new LoggedSetInput("Cardio", 0, TimeSpan.FromSeconds(activity.MovingTime), (decimal)activity.Distance / 1000m, "Km", null, null, null, null)])],
            null,
            activity.StartDate,
            StravaActivityMapper.ExternalId(activity.Id),
            activity.PerceivedExertion is double pe ? (int)Math.Round(pe) : null));
}

public sealed class FakeStravaWebhookState(long? subscriptionId) : IStravaWebhookState
{
    public long? SubscriptionId { get; set; } = subscriptionId;
}
