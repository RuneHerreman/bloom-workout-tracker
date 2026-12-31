using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.Strava;

/// <summary>Strava behind the <see cref="IActivitySource"/> port: OAuth, the activity API and its rate limits.</summary>
public class StravaActivitySource(
    HttpClient http,
    IOptions<StravaOptions> options,
    StravaWebhookState webhookState,
    ILogger<StravaActivitySource> logger
) : IActivitySource
{
    public const string SourceName = "strava";
    private const string BaseUrl = "https://www.strava.com/api/v3";
    private const int PageSize = 100;
    /// <summary>A ride can be uploaded after a newer one: every sync asks for this many days before the newest activity it has seen.</summary>
    public const int OverlapDays = 3;

    public string DisplayName => "Strava";
    public string Name => SourceName;

    public bool PushesActivities => webhookState.SubscriptionId.HasValue;
    public bool RecordsTracks => true;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public string? CategoryOf(string exercise) => StravaSportTypes.CategoryOfExercise(exercise);

    public string BuildAuthUrl(string state)
    {
        var opts = options.Value;
        return "https://www.strava.com/oauth/authorize" +
               $"?client_id={opts.ClientId}" +
               $"&redirect_uri={Uri.EscapeDataString(opts.RedirectUri)}" +
               $"&response_type=code" +
               $"&approval_prompt=auto" +
               $"&scope=activity:read_all" +
               $"&state={Uri.EscapeDataString(state)}";
    }

    public async Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default)
    {
        var opts = options.Value;
        var response = await http.PostAsync("https://www.strava.com/oauth/token",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = opts.ClientId,
                ["client_secret"] = opts.ClientSecret,
                ["code"] = code,
                ["grant_type"] = "authorization_code",
            }), ct);

        response.EnsureSuccessStatusCode();
        var raw = await response.Content.ReadFromJsonAsync<StravaTokenResponse>(JsonOpts, ct)
                  ?? throw new InvalidOperationException("Strava token response was null");

        var athlete = raw.Athlete ?? throw new InvalidOperationException("No athlete data in Strava response");
        var expiresAt = DateTimeOffset.FromUnixTimeSeconds(raw.ExpiresAt).UtcDateTime;

        return new SourceAccount(
            athlete.Id.ToString(CultureInfo.InvariantCulture),
            $"{athlete.FirstName} {athlete.LastName}".Trim(),
            new SourceTokens(raw.AccessToken, raw.RefreshToken, expiresAt)
        );
    }

    public async Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default)
    {
        var opts = options.Value;
        var response = await http.PostAsync("https://www.strava.com/oauth/token",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = opts.ClientId,
                ["client_secret"] = opts.ClientSecret,
                ["refresh_token"] = refreshToken,
                ["grant_type"] = "refresh_token",
            }), ct);

        // Only a refusal is null; an outage throws, so nobody is told to reconnect for it.
        if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Unauthorized)
        {
            logger.LogWarning("Strava refused the refresh token with {Status}", (int)response.StatusCode);
            return null;
        }
        response.EnsureSuccessStatusCode();
        var raw = await response.Content.ReadFromJsonAsync<StravaRefreshResponse>(JsonOpts, ct)
                  ?? throw new InvalidOperationException("Strava refresh response was null");

        return new SourceTokens(
            raw.AccessToken,
            raw.RefreshToken,
            DateTimeOffset.FromUnixTimeSeconds(raw.ExpiresAt).UtcDateTime
        );
    }

    public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
    {
        var after = since is { } s ? new DateTimeOffset(DateTime.SpecifyKind(s, DateTimeKind.Utc)).AddDays(-OverlapDays).ToUnixTimeSeconds() : (long?)null;
        for (var page = 1; ; page++)
        {
            ct.ThrowIfCancellationRequested();
            var activities = await GetActivities(accessToken, page, after, ct);
            yield return activities;
            if (activities.Count < PageSize) yield break;
        }
    }

    private async Task<List<SourceActivity>> GetActivities(string accessToken, int page, long? after, CancellationToken ct)
    {
        var url = $"{BaseUrl}/athlete/activities?per_page={PageSize}&page={page}";
        if (after.HasValue) url += $"&after={after.Value}";

        using var resp = await SendWithRateLimitRetry(
            () => AuthorizedGet(accessToken, url),
            ct);

        if (!resp.IsSuccessStatusCode)
        {
            // Strava's error body names the actual problem (missing scope, app limits, ...);
            // the bare status code alone isn't enough to diagnose a failed import.
            var body = await resp.Content.ReadAsStringAsync(ct);
            logger.LogWarning("Strava activities request failed with {Status}: {Body}", (int)resp.StatusCode, body);
            if (resp.StatusCode == System.Net.HttpStatusCode.Unauthorized)
                throw new ActivitySourceAccessRevokedException("Strava no longer accepts Bloom's access. Reconnect Strava in your profile.");
        }
        resp.EnsureSuccessStatusCode();
        var raw = await resp.Content.ReadFromJsonAsync<List<StravaActivity>>(JsonOpts, ct) ?? [];
        return raw.Select(ToResult).ToList();
    }

    public async Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default)
    {
        using var resp = await SendWithRateLimitRetry(
            () => AuthorizedGet(accessToken, $"{BaseUrl}/activities/{activityId}"),
            ct);

        if (resp.StatusCode == HttpStatusCode.NotFound) return null;
        if (!resp.IsSuccessStatusCode)
        {
            var body = await resp.Content.ReadAsStringAsync(ct);
            logger.LogWarning("Strava activity request failed with {Status}: {Body}", (int)resp.StatusCode, body);
        }
        resp.EnsureSuccessStatusCode();
        var raw = await resp.Content.ReadFromJsonAsync<StravaActivity>(JsonOpts, ct);
        return raw is null ? null : ToResult(raw);
    }

    public async Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default)
    {
        var url = $"{BaseUrl}/activities/{activity.Id}/streams?keys=latlng,altitude,time,heartrate,cadence,watts&key_by_type=true";

        using var resp = await SendWithRateLimitRetry(
            () => AuthorizedGet(accessToken, url),
            ct);

        // Gone or no longer visible: no track to be had. Anything else is a failure, so the caller can try again.
        if (resp.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden) return [];
        resp.EnsureSuccessStatusCode();

        var raw = await resp.Content.ReadFromJsonAsync<StravaStreams>(JsonOpts, ct);
        if (raw?.LatLng?.Data is not { Count: > 0 } latLng || raw.Time?.Data is not { Count: > 0 } times) return [];

        static T? At<T>(List<T>? stream, int i) where T : struct => stream is not null && i < stream.Count ? stream[i] : null;
        var track = new List<ActivityTrackPoint>();
        for (var i = 0; i < Math.Min(latLng.Count, times.Count); i++)
        {
            if (latLng[i].Count < 2) continue;
            track.Add(new ActivityTrackPoint(activity.StartedAt.AddSeconds(times[i]), latLng[i][0], latLng[i][1],
                At(raw.Altitude?.Data, i), At(raw.HeartRate?.Data, i), At(raw.Cadence?.Data, i), At(raw.Watts?.Data, i)));
        }
        return track;
    }

    // Longest we're willing to stall the calling HTTP request on a Strava 429.
    private static readonly TimeSpan MaxRetryDelay = TimeSpan.FromSeconds(10);

    private async Task<HttpResponseMessage> SendWithRateLimitRetry(Func<HttpRequestMessage> requestFactory, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            using var req = requestFactory();
            var resp = await http.SendAsync(req, ct);

            if (resp.StatusCode != HttpStatusCode.TooManyRequests)
                return resp;

            var delay = resp.Headers.RetryAfter?.Delta ?? MaxRetryDelay;
            if (delay > MaxRetryDelay || attempt == 3)
                throw new ActivitySourceRateLimitedException(
                    $"Strava rate limit hit; retry suggested after {delay.TotalSeconds}s.");

            logger.LogWarning("Strava rate limit hit. Waiting {Delay}s before retry (attempt {Attempt}/3)", delay.TotalSeconds, attempt);
            await Task.Delay(delay, ct);
        }

        throw new ActivitySourceRateLimitedException("Strava rate limit exceeded after retries.");
    }

    private static HttpRequestMessage AuthorizedGet(string accessToken, string url) =>
        new(HttpMethod.Get, url)
        {
            Headers = { Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken) }
        };

    private SourceActivity ToResult(StravaActivity a) =>
        new(a.Id.ToString(CultureInfo.InvariantCulture), a.Name, ExerciseFor(a), a.StartDate, a.ElapsedTime, a.MovingTime, a.Distance, a.PerceivedExertion,
            Category: StravaSportTypes.Category(a.SportType), HasTrack: !string.IsNullOrEmpty(a.Map?.SummaryPolyline));

    private string ExerciseFor(StravaActivity a)
    {
        if (StravaSportTypes.ExerciseNames.TryGetValue(a.SportType, out var name)) return name;
        logger.LogWarning("Unknown Strava sport type '{SportType}' for activity {ActivityId}; importing it as '{Fallback}'",
            a.SportType, a.Id, StravaSportTypes.Fallback);
        return StravaSportTypes.Fallback;
    }
}
