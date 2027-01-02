using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.IntervalsIcu;

/// <summary>
/// intervals.icu behind the <see cref="IActivitySource"/> port: the hub that head units and watches (Magene, Coros, Polar, ...)
/// upload to. What it got from Strava it may not pass on, so those activities are left out.
/// </summary>
public sealed class IntervalsIcuActivitySource(
    HttpClient http,
    IOptions<IntervalsIcuOptions> options,
    ILogger<IntervalsIcuActivitySource> logger
) : IActivitySource
{
    public const string SourceName = "intervals-icu";
    /// <summary>A device uploads late: every sync re-reads this many days before the newest activity it has seen.</summary>
    public const int OverlapDays = 3;

    /// <summary>Marks a stored token as the person's own API key, which is sent differently from an OAuth token.</summary>
    private const string KeyPrefix = "api-key:";
    private const string BaseUrl = "https://intervals.icu/api/v1";
    /// <summary>Activities handed over at a time, so a long history is saved in steps.</summary>
    private const int PageSize = 100;
    private const string Fields = "id,name,type,start_date,elapsed_time,moving_time,distance,perceived_exertion,icu_rpe,average_heartrate,calories,source,stream_types";
    private static readonly DateOnly HistoryStart = new(1990, 1, 1);
    /// <summary>Its access tokens don't expire.</summary>
    private static readonly DateTime Never = new(9999, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    /// <summary>Longest we're willing to stall the calling request on a 429.</summary>
    private static readonly TimeSpan MaxRetryDelay = TimeSpan.FromSeconds(10);

    public string Name => SourceName;
    public string DisplayName => "intervals.icu";
    public bool PushesActivities => false;
    public bool RecordsTracks => true;

    public string? CategoryOf(string exercise) => IntervalsIcuSportTypes.CategoryOfExercise(exercise);

    public string BuildAuthUrl(string state) =>
        "https://intervals.icu/oauth/authorize" +
        $"?client_id={Uri.EscapeDataString(options.Value.ClientId)}" +
        $"&redirect_uri={Uri.EscapeDataString(options.Value.RedirectUri)}" +
        "&scope=ACTIVITY:READ,CALENDAR:WRITE" +
        $"&state={Uri.EscapeDataString(state)}";

    public async Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default)
    {
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = options.Value.ClientId,
            ["client_secret"] = options.Value.ClientSecret,
            ["code"] = code,
        });
        using var response = await http.PostAsync("https://intervals.icu/api/oauth/token", content, ct);
        response.EnsureSuccessStatusCode();
        var raw = await response.Content.ReadFromJsonAsync<IntervalsIcuTokenResponse>(ct)
                  ?? throw new InvalidOperationException("The intervals.icu token response was null");
        var athlete = raw.Athlete ?? throw new InvalidOperationException("No athlete in the intervals.icu token response");

        return new SourceAccount(
            athlete.Id,
            string.IsNullOrWhiteSpace(athlete.Name) ? DisplayName : athlete.Name,
            new SourceTokens(raw.AccessToken, string.Empty, Never),
            MissingPermissions: !CanReadActivities(raw.Scope));
    }

    public async Task<SourceAccount?> AccountForKey(string apiKey, CancellationToken ct = default)
    {
        var token = KeyPrefix + apiKey;
        try
        {
            using var response = await Get(token, $"{BaseUrl}/athlete/0/profile", ct);
            response.EnsureSuccessStatusCode();
            var athlete = (await response.Content.ReadFromJsonAsync<IntervalsIcuProfile>(ct))?.Athlete
                ?? throw new InvalidOperationException("No athlete in the intervals.icu profile");
            return new SourceAccount(athlete.Id, string.IsNullOrWhiteSpace(athlete.Name) ? DisplayName : athlete.Name, new SourceTokens(token, string.Empty, Never));
        }
        catch (ActivitySourceAccessRevokedException)
        {
            return null;
        }
    }

    /// <summary>There is nothing to refresh; a token that stopped working needs a new connection.</summary>
    public Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => Task.FromResult<SourceTokens?>(null);

    public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
    {
        var from = since is { } s ? DateOnly.FromDateTime(s).AddDays(-OverlapDays) : HistoryStart;
        // It filters by the local start date; tomorrow's end bound covers every time zone. Athlete 0 is the token's owner.
        var to = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(2);
        var url = string.Create(CultureInfo.InvariantCulture, $"{BaseUrl}/athlete/0/activities?oldest={from:yyyy-MM-dd}&newest={to:yyyy-MM-dd}&fields={Fields}");

        using var response = await Get(accessToken, url, ct);
        response.EnsureSuccessStatusCode();
        var raw = await response.Content.ReadFromJsonAsync<List<IntervalsIcuActivity>>(ct) ?? [];
        foreach (var page in raw.Select(ToActivity).OfType<SourceActivity>().Chunk(PageSize))
            yield return page;
    }

    public async Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default)
    {
        using var response = await Get(accessToken, $"{BaseUrl}/activity/{Uri.EscapeDataString(activityId)}", ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<IntervalsIcuActivity>(ct) is { } raw ? ToActivity(raw) : null;
    }

    public async Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default)
    {
        using var response = await Get(accessToken,
            $"{BaseUrl}/activity/{Uri.EscapeDataString(activity.Id)}/streams.json?types=time,latlng,altitude,heartrate,cadence,watts", ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return [];
        response.EnsureSuccessStatusCode();
        return IntervalsIcuTrack.From(activity.StartedAt, await response.Content.ReadFromJsonAsync<List<IntervalsIcuStreamData>>(ct) ?? []);
    }

    /// <summary>Null when there is nothing to log: a Strava activity (an empty stub), or one without a type or a start.</summary>
    private static SourceActivity? ToActivity(IntervalsIcuActivity a)
    {
        if (string.Equals(a.Source, "STRAVA", StringComparison.OrdinalIgnoreCase)) return null;
        if (string.IsNullOrWhiteSpace(a.Type) || a.StartDate is not { } start || IntervalsIcuSportTypes.Of(a.Type) is not { } kind) return null;

        var elapsed = a.ElapsedTime ?? a.MovingTime ?? 0;
        return new SourceActivity(a.Id, string.IsNullOrWhiteSpace(a.Name) ? kind.Exercise : a.Name, kind.Exercise, Utc(start),
            elapsed, a.MovingTime ?? elapsed, a.Distance ?? 0, a.PerceivedExertion ?? a.Rpe,
            Category: kind.Category, AvgHeartRate: Rounded(a.AverageHeartRate), Kcal: Rounded(a.Calories),
            HasTrack: a.StreamTypes?.Contains("latlng") == true);
    }

    private static int? Rounded(double? value) => value is > 0 and < int.MaxValue ? (int)Math.Round(value.Value) : null;

    private static DateTime Utc(DateTime value) =>
        value.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(value, DateTimeKind.Utc) : value.ToUniversalTime();

    /// <summary>Write access includes reading. An answer that doesn't name the scopes is taken as what we asked for.</summary>
    private static bool CanReadActivities(string? scope) =>
        string.IsNullOrWhiteSpace(scope) || scope.Split([',', ' '], StringSplitOptions.RemoveEmptyEntries).Any(s => s is "ACTIVITY:READ" or "ACTIVITY:WRITE");

    internal static AuthenticationHeaderValue Authorization(string token) =>
        token.StartsWith(KeyPrefix, StringComparison.Ordinal)
            ? new("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"API_KEY:{token[KeyPrefix.Length..]}")))
            : new("Bearer", token);

    private async Task<HttpResponseMessage> Get(string accessToken, string url, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = Authorization(accessToken);
            var response = await http.SendAsync(request, ct);

            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                logger.LogWarning("intervals.icu refused access with {Status}", (int)response.StatusCode);
                response.Dispose();
                throw new ActivitySourceAccessRevokedException($"{DisplayName} no longer accepts Bloom's access. Connect it again in Profile → Connected apps.");
            }
            if (response.StatusCode != HttpStatusCode.TooManyRequests) return response;

            var delay = response.Headers.RetryAfter?.Delta ?? MaxRetryDelay;
            response.Dispose();
            if (delay > MaxRetryDelay || attempt == 3)
                throw new ActivitySourceRateLimitedException($"intervals.icu rate limit hit; retry suggested after {delay.TotalSeconds}s.");

            logger.LogWarning("intervals.icu rate limit hit. Waiting {Delay}s before retry (attempt {Attempt}/3)", delay.TotalSeconds, attempt);
            await Task.Delay(delay, ct);
        }
    }
}
