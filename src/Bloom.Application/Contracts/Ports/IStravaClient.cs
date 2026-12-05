namespace Bloom.Application.Contracts.Ports;

public record StravaTokenExchangeResult(
    string AccessToken,
    string RefreshToken,
    DateTime ExpiresAt,
    long AthleteId,
    string AthleteName
);

public record StravaTokenRefreshResult(
    string AccessToken,
    string RefreshToken,
    DateTime ExpiresAt
);

public record StravaActivityResult(
    long Id,
    string Name,
    string SportType,
    DateTime StartDate,
    int ElapsedTime,
    int MovingTime,
    float Distance,
    /// <summary>Strava's perceived_exertion (1-10); null when the athlete didn't set one.</summary>
    double? PerceivedExertion = null
);

public record StravaActivityStreamsResult(
    List<List<double>> LatLng,
    List<double>? Altitude,
    List<int> Time,
    /// <summary>Sensor streams, null when the activity has none (indoor, no strap, no power meter).</summary>
    List<int>? HeartRate = null,
    List<int>? Cadence = null,
    List<int>? Watts = null
);

public interface IStravaClient
{
    string BuildAuthUrl(string state);
    Task<StravaTokenExchangeResult> ExchangeCode(string code, CancellationToken ct = default);
    Task<StravaTokenRefreshResult?> TryRefreshToken(string refreshToken, CancellationToken ct = default);
    Task<List<StravaActivityResult>> GetActivities(string accessToken, int page, int perPage = 100, long? after = null, CancellationToken ct = default);
    /// <summary>One detailed activity by id (unlike the list, it includes perceived_exertion), or null when Strava no longer has it (deleted, or not visible to this token).</summary>
    Task<StravaActivityResult?> GetActivity(string accessToken, long activityId, CancellationToken ct = default);
    Task<StravaActivityStreamsResult?> GetActivityStreams(string accessToken, long activityId, CancellationToken ct = default);
}
