using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.Contracts.Ports;

/// <param name="RefreshToken">Empty when the source has none: its access token doesn't expire (<paramref name="ExpiresAt"/> far away).</param>
public sealed record SourceTokens(string AccessToken, string RefreshToken, DateTime ExpiresAt);

/// <summary>The account a person just linked: its id and name at the source, and the tokens to read it.</summary>
/// <param name="MissingPermissions">The person unticked something Bloom needs on the consent screen; nothing was read.</param>
public sealed record SourceAccount(string ExternalAccountId, string Name, SourceTokens Tokens, bool MissingPermissions = false);

/// <summary>One recorded point of an activity. Sensors are null when the device didn't record them.</summary>
public sealed record ActivityTrackPoint(
    DateTime Time,
    double Latitude,
    double Longitude,
    double? Elevation = null,
    int? HeartRate = null,
    int? Cadence = null,
    int? Power = null
);

/// <summary>An activity as a source reports it, already in Bloom's terms.</summary>
/// <param name="Id">The source's id for the activity, stable across edits.</param>
/// <param name="Exercise">Name of the Bloom catalog exercise it is ("Outdoor Run"); the adapter maps its own sport types.</param>
/// <param name="StartedAt">UTC.</param>
/// <param name="PerceivedExertion">1-10, null when the athlete didn't rate it.</param>
/// <param name="Category">The kind of activity for inbox rules: running, cycling, walking, swimming, strength or other. Null reads as other.</param>
/// <param name="AvgHeartRate">Average beats per minute, when the device measured it.</param>
/// <param name="Kcal">Energy burned, when the device reports it.</param>
/// <param name="HasTrack">The source holds a GPS track for it (known from the listing, before the track is fetched).</param>
public sealed record SourceActivity(
    string Id,
    string Name,
    string Exercise,
    DateTime StartedAt,
    int ElapsedSeconds,
    int MovingSeconds,
    double DistanceMeters,
    double? PerceivedExertion = null,
    string? Category = null,
    int? AvgHeartRate = null,
    int? Kcal = null,
    bool HasTrack = false
);

/// <summary>
/// An app that records activities (Strava, Garmin, ...), connected over OAuth. Every connector implements this port;
/// the use cases in <c>Application/ActivitySources</c> work the same for all of them. Adapters handle paging, rate
/// limits and the vendor's vocabulary.
/// </summary>
public interface IActivitySource
{
    /// <summary>Stable key ("strava"): names the connection and prefixes the external ids of imported workouts.</summary>
    string Name { get; }

    /// <summary>The app's name as people know it ("Strava").</summary>
    string DisplayName { get; }

    /// <summary>True while the source pushes new activities to Bloom (webhooks), so polling is only a safety net.</summary>
    bool PushesActivities { get; }

    /// <summary>Whether this person's settings let the source import at all (the module its activities belong to is on). Off means no
    /// requests and nothing imported, and never deletes anything.</summary>
    bool IsEnabledFor(UserPreferences preferences) => preferences.CardioModule;

    /// <summary>Its activities come with a recorded track (GPS, heart rate), so a missing one is worth asking for again.</summary>
    bool RecordsTracks => false;

    /// <summary>The category (<see cref="SourceActivity.Category"/>) of the activities this source brings in as this exercise; null when it brings none
    /// in as it, or of more than one category.</summary>
    string? CategoryOf(string exercise);

    string BuildAuthUrl(string state);
    Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default);
    /// <summary>The account a person's own API key belongs to, for a source that has those; null when it refused the key.</summary>
    Task<SourceAccount?> AccountForKey(string apiKey, CancellationToken ct = default) =>
        throw new NotSupportedException($"{DisplayName} has no API keys.");
    /// <summary>New tokens, or null when the app refuses the refresh token (reconnecting is the only fix). Anything else that
    /// goes wrong throws.</summary>
    Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default);

    /// <summary>Activities that started after <paramref name="since"/> (all of them when null), a page at a time. The adapter also gives those of
    /// a few days before it, for one uploaded late; the importer skips what it knows.</summary>
    IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, CancellationToken ct = default);
    /// <summary>One activity, or null when the source no longer has it (deleted, or not visible to this token).</summary>
    Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default);
    /// <summary>The activity's recorded track; empty when there is none (indoor, manual entry). Throws when the request fails.</summary>
    Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default);
}
