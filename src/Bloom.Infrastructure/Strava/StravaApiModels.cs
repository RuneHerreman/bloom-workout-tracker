using System.Text.Json.Serialization;

namespace Bloom.Infrastructure.Strava;

public record StravaTokenResponse(
    [property: JsonPropertyName("access_token")] string AccessToken,
    [property: JsonPropertyName("refresh_token")] string RefreshToken,
    [property: JsonPropertyName("expires_at")] long ExpiresAt,
    [property: JsonPropertyName("athlete")] StravaAthleteData? Athlete
);

public record StravaRefreshResponse(
    [property: JsonPropertyName("access_token")] string AccessToken,
    [property: JsonPropertyName("refresh_token")] string RefreshToken,
    [property: JsonPropertyName("expires_at")] long ExpiresAt
);

public record StravaAthleteData(
    [property: JsonPropertyName("id")] long Id,
    [property: JsonPropertyName("firstname")] string FirstName,
    [property: JsonPropertyName("lastname")] string LastName
);

public record StravaActivity(
    [property: JsonPropertyName("id")] long Id,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("sport_type")] string SportType,
    [property: JsonPropertyName("start_date")] DateTime StartDate,
    [property: JsonPropertyName("start_date_local")] DateTime StartDateLocal,
    [property: JsonPropertyName("elapsed_time")] int ElapsedTime,
    [property: JsonPropertyName("moving_time")] int MovingTime,
    [property: JsonPropertyName("distance")] float Distance,
    [property: JsonPropertyName("perceived_exertion")] double? PerceivedExertion = null,
    [property: JsonPropertyName("map")] StravaMap? Map = null
);

/// <summary>The route preview Strava lists with an activity; an empty polyline means no GPS track.</summary>
public record StravaMap([property: JsonPropertyName("summary_polyline")] string? SummaryPolyline);

public record StravaStreams(
    [property: JsonPropertyName("latlng")] StravaStreamData<List<double>>? LatLng,
    [property: JsonPropertyName("altitude")] StravaStreamData<double>? Altitude,
    [property: JsonPropertyName("time")] StravaStreamData<int>? Time,
    [property: JsonPropertyName("heartrate")] StravaStreamData<int>? HeartRate = null,
    [property: JsonPropertyName("cadence")] StravaStreamData<int>? Cadence = null,
    [property: JsonPropertyName("watts")] StravaStreamData<int>? Watts = null
);

public record StravaStreamData<T>(
    [property: JsonPropertyName("data")] List<T> Data
);
