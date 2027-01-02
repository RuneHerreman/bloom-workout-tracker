using System.Text.Json;
using System.Text.Json.Serialization;

namespace Bloom.Infrastructure.IntervalsIcu;

/// <summary>There is no refresh token and no expiry: the access token works until the person withdraws it.</summary>
/// <param name="Scope">What the person allowed, comma separated ("ACTIVITY:READ").</param>
public sealed record IntervalsIcuTokenResponse(
    [property: JsonPropertyName("access_token")] string AccessToken,
    [property: JsonPropertyName("scope")] string? Scope,
    [property: JsonPropertyName("athlete")] IntervalsIcuAthlete? Athlete
);

public sealed record IntervalsIcuAthlete(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("name")] string? Name
);

public sealed record IntervalsIcuProfile([property: JsonPropertyName("athlete")] IntervalsIcuAthlete? Athlete);

/// <param name="StartDate">UTC.</param>
/// <param name="Source">Where intervals.icu got it ("OAUTH_CLIENT", "GARMIN_CONNECT", "STRAVA", ...).</param>
/// <param name="StreamTypes">The recorded streams it has; "latlng" means a GPS track.</param>
public sealed record IntervalsIcuActivity(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("name")] string? Name = null,
    [property: JsonPropertyName("type")] string? Type = null,
    [property: JsonPropertyName("start_date")] DateTime? StartDate = null,
    [property: JsonPropertyName("elapsed_time")] int? ElapsedTime = null,
    [property: JsonPropertyName("moving_time")] int? MovingTime = null,
    [property: JsonPropertyName("distance")] double? Distance = null,
    [property: JsonPropertyName("perceived_exertion")] double? PerceivedExertion = null,
    [property: JsonPropertyName("icu_rpe")] int? Rpe = null,
    [property: JsonPropertyName("average_heartrate")] double? AverageHeartRate = null,
    [property: JsonPropertyName("calories")] double? Calories = null,
    [property: JsonPropertyName("source")] string? Source = null,
    [property: JsonPropertyName("stream_types")] IReadOnlyList<string>? StreamTypes = null
);

/// <summary>One recorded stream, a value per sample. The documentation types the data as "object", so it is read defensively.</summary>
/// <param name="Data2">The second half of a stream with two values per sample (the longitudes of "latlng").</param>
public sealed record IntervalsIcuStreamData(
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("data")] JsonElement Data = default,
    [property: JsonPropertyName("data2")] JsonElement Data2 = default
);

/// <summary>Something on the calendar; a planned workout is category "WORKOUT".</summary>
/// <param name="StartDateLocal">A day, as midnight on the person's clock.</param>
/// <param name="Description">The workout text its steps are read from.</param>
/// <param name="Uid">Our own key for it.</param>
public sealed record IntervalsIcuEvent(
    [property: JsonPropertyName("category")] string Category,
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("start_date_local")] string StartDateLocal,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("description")] string Description,
    [property: JsonPropertyName("uid")] string Uid
);

public sealed record IntervalsIcuEventId([property: JsonPropertyName("id")] long Id);
