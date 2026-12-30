using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// <see cref="IHealthDataSource"/> over the Google Health API v4 (REST). Splits ranges to respect the API's
/// window limits and follows page tokens, so callers ask for any date range.
/// </summary>
public class GoogleHealthApiClient(
    HttpClient http,
    IOptions<GoogleHealthOptions> options,
    GoogleServiceAccountToken projectToken,
    ILogger<GoogleHealthApiClient> logger
) : IHealthDataSource, IGoogleExerciseReader
{
    public const string SourceName = "google-health";

    public string Name => SourceName;
    public string DisplayName => "Google Health";
    public Bloom.Domain.Health.HealthDataSource Origin => Bloom.Domain.Health.HealthDataSource.GoogleHealth;

    public const string BaseUrl = "https://health.googleapis.com/v4";
    private const string AuthorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
    private const string TokenUrl = "https://oauth2.googleapis.com/token";

    /// <summary>Data types Bloom reads, as the API names them; also what the webhook subscription covers.</summary>
    public static readonly IReadOnlyList<string> DataTypes = ["steps", "sleep", "daily-resting-heart-rate", "daily-heart-rate-variability"];

    /// <summary>Most data types roll up at most 90 days per request.</summary>
    private const int RollUpWindowDays = 90;
    /// <summary>Active minutes only 14.</summary>
    private const int ActiveMinutesWindowDays = 14;
    /// <summary>A guard against a page token that never ends.</summary>
    private const int MaxPages = 5000;
    /// <summary>The list endpoint's largest page (exercise and sleep stay at their own cap of 25): fewer round trips per day of heart rate.</summary>
    private const int MaxPageSize = 10_000;

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public IReadOnlyList<string> RequiredScopes { get; } =
    [
        "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
        "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
        "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
    ];

    /// <summary>
    /// Asked for but not required: without it the food log just isn't imported, and a connection made before Bloom read
    /// food keeps working (connecting again asks for it).
    /// </summary>
    public IReadOnlyList<string> OptionalScopes { get; } =
    [
        "https://www.googleapis.com/auth/googlehealth.nutrition.readonly",
    ];

    public string BuildAuthUrl(string state)
    {
        var o = options.Value;
        return AuthorizeUrl +
               $"?client_id={Uri.EscapeDataString(o.ClientId)}" +
               $"&redirect_uri={Uri.EscapeDataString(o.RedirectUri)}" +
               "&response_type=code" +
               $"&scope={Uri.EscapeDataString(string.Join(' ', RequiredScopes.Concat(OptionalScopes)))}" +
               // Offline access for a refresh token; consent so a reconnect gets a fresh one too.
               "&access_type=offline&prompt=consent&include_granted_scopes=true" +
               $"&state={Uri.EscapeDataString(state)}";
    }

    public async Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default)
    {
        var o = options.Value;
        using var response = await http.PostAsync(TokenUrl, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = o.ClientId,
            ["client_secret"] = o.ClientSecret,
            ["code"] = code,
            ["grant_type"] = "authorization_code",
            ["redirect_uri"] = o.RedirectUri,
        }), ct);
        await EnsureSuccess(response, "token exchange", ct);
        var tokens = ToTokens(await Read<GoogleTokenResponse>(response, ct));
        var sourceTokens = new SourceTokens(tokens.AccessToken,
            tokens.RefreshToken ?? throw new HealthSourceApiException("Google sent no refresh token."), tokens.ExpiresAt);
        // Without every read scope nothing is stored, and no identity is looked up.
        if (RequiredScopes.Except(tokens.GrantedScopes).Any()) return new SourceAccount("", DisplayName, sourceTokens, MissingPermissions: true);
        return new SourceAccount(await GetHealthUserId(tokens.AccessToken, ct), DisplayName, sourceTokens);
    }

    public async Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default)
    {
        var o = options.Value;
        using var response = await http.PostAsync(TokenUrl, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = o.ClientId,
            ["client_secret"] = o.ClientSecret,
            ["refresh_token"] = refreshToken,
            ["grant_type"] = "refresh_token",
        }), ct);
        // Only a refusal (invalid_grant) is null; an outage throws, so nobody is told to reconnect for it.
        if (response.StatusCode == System.Net.HttpStatusCode.BadRequest)
        {
            logger.LogWarning("Google refused the refresh token with {Status}: {Body}", (int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));
            return null;
        }
        response.EnsureSuccessStatusCode();
        // Google usually doesn't send a new refresh token on a refresh: the one we have stays valid.
        var refreshed = ToTokens(await Read<GoogleTokenResponse>(response, ct));
        return new SourceTokens(refreshed.AccessToken, refreshed.RefreshToken ?? refreshToken, refreshed.ExpiresAt);
    }

    private async Task<string> GetHealthUserId(string accessToken, CancellationToken ct = default)
    {
        using var response = await http.SendAsync(Get(accessToken, $"{BaseUrl}/users/me/identity"), ct);
        await EnsureSuccess(response, "identity", ct);
        var identity = await Read<GoogleIdentity>(response, ct);
        return string.IsNullOrWhiteSpace(identity.HealthUserId)
            ? throw new InvalidOperationException("Google Health returned no healthUserId; is Google Health linked to this Google account?")
            : identity.HealthUserId;
    }

    public async Task<IReadOnlyList<StepsDay>> GetDailySteps(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        [.. ParseSteps(new GoogleDailyRollUpResponse(await DailyRollUp(accessToken, "steps", RollUpWindowDays, from, to, ct), null))];

    public async Task<IReadOnlyList<ActiveMinutesDay>> GetDailyActiveMinutes(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        [.. ParseActiveMinutes(new GoogleDailyRollUpResponse(await DailyRollUp(accessToken, "active-minutes", ActiveMinutesWindowDays, from, to, ct), null))];

    /// <summary>A data type's totals per local day, in windows of at most <paramref name="windowDays"/>.</summary>
    private async Task<List<GoogleDailyRollupDataPoint>> DailyRollUp(string accessToken, string dataType, int windowDays, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var points = new List<GoogleDailyRollupDataPoint>();
        for (var start = from; start < to; start = start.AddDays(windowDays))
        {
            var end = start.AddDays(windowDays) < to ? start.AddDays(windowDays) : to;
            string? pageToken = null;
            var page = 0;
            do
            {
                var body = new GoogleDailyRollUpRequest(
                    new GoogleCivilTimeInterval(new GoogleCivilDateTime(GoogleDate.From(start)), new GoogleCivilDateTime(GoogleDate.From(end))),
                    WindowSizeDays: 1, PageSize: windowDays, pageToken);
                using var response = await SendWaitingOutQuota(() => PostRollUp(accessToken, dataType, body), ct);
                await EnsureSuccess(response, $"{dataType} roll-up", ct);
                var result = await Read<GoogleDailyRollUpResponse>(response, ct);
                points.AddRange(result.RollupDataPoints ?? []);
                pageToken = result.NextPageToken;
            } while (!string.IsNullOrEmpty(pageToken) && ++page < MaxPages);
        }
        return points;
    }

    public async Task<IReadOnlyList<SleepRecord>> GetSleep(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        var filter = $"sleep.interval.end_time >= \"{Rfc3339(from)}\" AND sleep.interval.end_time < \"{Rfc3339(to)}\"";
        var points = await List(accessToken, "sleep", filter, pageSize: 25, ct);
        return [.. points.Select(ParseSleep).OfType<SleepRecord>()];
    }

    public async Task<IReadOnlyList<DailyHealthValue>> GetDailyRestingHeartRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        // Filters name the data type in snake_case (the JSON field is camelCase: dailyRestingHeartRate).
        var filter = $"daily_resting_heart_rate.date >= \"{from:yyyy-MM-dd}\" AND daily_resting_heart_rate.date < \"{to:yyyy-MM-dd}\"";
        var points = await List(accessToken, "daily-resting-heart-rate", filter, pageSize: MaxPageSize, ct);
        return [.. points.Select(p => p.DailyRestingHeartRate)
            .Where(r => r?.Date is not null && r.BeatsPerMinute is > 0)
            .Select(r => new DailyHealthValue(r!.Date!.ToDateOnly(), r.BeatsPerMinute!.Value))];
    }

    public async Task<IReadOnlyList<DailyHealthValue>> GetDailyHrv(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        var filter = $"daily_heart_rate_variability.date >= \"{from:yyyy-MM-dd}\" AND daily_heart_rate_variability.date < \"{to:yyyy-MM-dd}\"";
        var points = await List(accessToken, "daily-heart-rate-variability", filter, pageSize: MaxPageSize, ct);
        return [.. points.Select(p => p.DailyHeartRateVariability)
            .Where(h => h?.Date is not null)
            .Select(h => (h!.Date!, Ms: h.AverageHeartRateVariabilityMilliseconds ?? h.DeepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds))
            .Where(h => h.Ms is > 0)
            .Select(h => new DailyHealthValue(h.Item1.ToDateOnly(), Math.Round((decimal)h.Ms!.Value, 1)))];
    }

    public async Task<IReadOnlyList<DailyHealthValue>> GetDailyOxygenSaturation(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        ParseDaily(await List(accessToken, "daily-oxygen-saturation", DateFilter("daily_oxygen_saturation", from, to), pageSize: MaxPageSize, ct),
            p => p.DailyOxygenSaturation is { } d ? (d.Date, d.AveragePercentage) : default);

    public async Task<IReadOnlyList<DailyHealthValue>> GetDailyRespiratoryRate(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        ParseDaily(await List(accessToken, "daily-respiratory-rate", DateFilter("daily_respiratory_rate", from, to), pageSize: MaxPageSize, ct),
            p => p.DailyRespiratoryRate is { } d ? (d.Date, d.BreathsPerMinute) : default);

    public async Task<IReadOnlyList<DailyHealthValue>> GetDailyVo2Max(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        ParseDaily(await List(accessToken, "daily-vo2-max", DateFilter("daily_vo2_max", from, to), pageSize: MaxPageSize, ct),
            p => p.DailyVo2Max is { } d ? (d.Date, d.Vo2Max) : default);

    public async Task<IReadOnlyList<WeightSample>> GetWeights(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        ParseWeights(await List(accessToken, "weight", TimeFilter("weight", from, to), pageSize: MaxPageSize, ct));

    public async Task<IReadOnlyList<BodyFatSample>> GetBodyFat(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default) =>
        ParseBodyFat(await List(accessToken, "body-fat", TimeFilter("body_fat", from, to), pageSize: MaxPageSize, ct));

    public async Task<IReadOnlyList<HeartRateSample>> GetHeartRate(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        var filter = $"heart_rate.sample_time.physical_time >= \"{Rfc3339(from)}\" AND heart_rate.sample_time.physical_time < \"{Rfc3339(to)}\"";
        var points = await List(accessToken, "heart-rate", filter, pageSize: MaxPageSize, ct);
        return ParseHeartRate(points);
    }

    public async Task<IReadOnlyList<NutritionRecord>> GetNutrition(string accessToken, DateTimeOffset from, DateTimeOffset to, CancellationToken ct = default)
    {
        // Sessions (food, workouts) are filtered on their local start; Google answers 400 to start_time here.
        var filter = $"nutrition_log.interval.civil_start_time >= \"{from:yyyy-MM-dd}\" AND nutrition_log.interval.civil_start_time < \"{to:yyyy-MM-dd}\"";
        var points = await List(accessToken, "nutrition-log", filter, pageSize: MaxPageSize, ct);
        return [.. points.Select(ParseNutrition).OfType<NutritionRecord>().OrderBy(r => r.Time)];
    }

    public async Task<IReadOnlyList<GoogleExerciseSession>> GetExercises(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        // Exercises can only be filtered by the local (civil) start date; the API returns at most 25 per page.
        var filter = $"exercise.interval.civil_start_time >= \"{from:yyyy-MM-dd}\" AND exercise.interval.civil_start_time < \"{to:yyyy-MM-dd}\"";
        return ParseExercises(await List(accessToken, "exercise", filter, pageSize: 25, ct));
    }

    public async Task<string?> Subscribe(string externalAccountId, string subscriptionId, CancellationToken ct = default)
    {
        var o = options.Value;
        if (!o.WebhooksEnabled) return null;

        using var request = new HttpRequestMessage(HttpMethod.Post,
            $"{SubscriberUrl(o)}/subscriptions?subscriptionId={Uri.EscapeDataString(subscriptionId)}")
        {
            Content = JsonContent.Create(new GoogleCreateSubscriptionPayload($"users/{externalAccountId}", [.. DataTypes]), options: Json),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await projectToken.Get(ct));
        using var response = await http.SendAsync(request, ct);
        if (response.StatusCode == HttpStatusCode.Conflict) return subscriptionId; // a reconnect: it's already there
        await EnsureSuccess(response, "subscription", ct);
        return subscriptionId;
    }

    public async Task Unsubscribe(string subscriptionId, CancellationToken ct = default)
    {
        var o = options.Value;
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"{SubscriberUrl(o)}/subscriptions/{Uri.EscapeDataString(subscriptionId)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await projectToken.Get(ct));
        using var response = await http.SendAsync(request, ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return;
        await EnsureSuccess(response, "unsubscribe", ct);
    }

    internal static string SubscriberUrl(GoogleHealthOptions o) =>
        $"{BaseUrl}/projects/{Uri.EscapeDataString(o.ProjectNumber)}/subscribers/{Uri.EscapeDataString(o.SubscriberId)}";

    // ── Parsing (internal so it is tested against recorded responses) ─────────────────────────────

    internal static IEnumerable<StepsDay> ParseSteps(GoogleDailyRollUpResponse response) =>
        (response.RollupDataPoints ?? [])
            .Where(p => p.CivilStartTime is not null && p.Steps?.CountSum is not null)
            .Select(p => new StepsDay(p.CivilStartTime!.Date.ToDateOnly(), p.Steps!.CountSum!.Value));

    /// <summary>
    /// A level that isn't listed had no minutes. A day without any level is a day nothing was worn, not a day of zero
    /// (even an hour of pottering about gives light minutes).
    /// </summary>
    internal static IEnumerable<ActiveMinutesDay> ParseActiveMinutes(GoogleDailyRollUpResponse response) =>
        (response.RollupDataPoints ?? [])
            .Where(p => p.CivilStartTime is not null && p.ActiveMinutes?.ActiveMinutesRollupByActivityLevel is { Count: > 0 })
            .Select(p =>
            {
                int Of(string level) => (int)Math.Clamp(p.ActiveMinutes!.ActiveMinutesRollupByActivityLevel!
                    .Where(l => string.Equals(l.ActivityLevel, level, StringComparison.OrdinalIgnoreCase)).Sum(l => l.ActiveMinutesSum ?? 0), 0, int.MaxValue / 4);
                return new ActiveMinutesDay(p.CivilStartTime!.Date.ToDateOnly(), Of("LIGHT"), Of("MODERATE"), Of("VIGOROUS"));
            });

    private static string DateFilter(string type, DateOnly from, DateOnly to) =>
        $"{type}.date >= \"{from:yyyy-MM-dd}\" AND {type}.date < \"{to:yyyy-MM-dd}\"";

    private static string TimeFilter(string type, DateTimeOffset from, DateTimeOffset to) =>
        $"{type}.sample_time.physical_time >= \"{Rfc3339(from)}\" AND {type}.sample_time.physical_time < \"{Rfc3339(to)}\"";

    internal static IReadOnlyList<DailyHealthValue> ParseDaily(IEnumerable<GoogleDataPoint> points, Func<GoogleDataPoint, (GoogleDate? Date, double? Value)> pick) =>
        [.. points.Select(pick)
            .Where(v => v.Date is not null && v.Value is > 0)
            .Select(v => new DailyHealthValue(v.Date!.ToDateOnly(), Math.Round((decimal)v.Value!.Value, 1)))];

    internal static IReadOnlyList<WeightSample> ParseWeights(IEnumerable<GoogleDataPoint> points) =>
        [.. points.Select(p => p.Weight)
            .Where(w => w?.SampleTime is not null && w.WeightGrams is > 0)
            .Select(w => new WeightSample(w!.SampleTime!.PhysicalTime.ToOffset(ParseOffset(w.SampleTime.UtcOffset)), Math.Round((decimal)w.WeightGrams!.Value / 1000m, 2)))
            .OrderBy(w => w.Time)];

    internal static IReadOnlyList<BodyFatSample> ParseBodyFat(IEnumerable<GoogleDataPoint> points) =>
        [.. points.Select(p => p.BodyFat)
            .Where(b => b?.SampleTime is not null && b.Percentage is > 0)
            .Select(b => new BodyFatSample(b!.SampleTime!.PhysicalTime.ToOffset(ParseOffset(b.SampleTime.UtcOffset)), Math.Round((decimal)b.Percentage!.Value, 1)))
            .OrderBy(b => b.Time)];

    internal static IReadOnlyList<HeartRateSample> ParseHeartRate(IEnumerable<GoogleDataPoint> points) =>
        [.. points.Select(p => p.HeartRate)
            .Where(h => h?.SampleTime is not null && h.BeatsPerMinute is > 0 and <= 300)
            .Select(h => new HeartRateSample(h!.SampleTime!.PhysicalTime, (int)h.BeatsPerMinute!.Value))
            .OrderBy(s => s.Time)];

    internal static IReadOnlyList<GoogleExerciseSession> ParseExercises(IEnumerable<GoogleDataPoint> points)
    {
        var sessions = new List<GoogleExerciseSession>();
        foreach (var p in points)
        {
            if (p.Exercise is not { Interval: { } interval } e || string.IsNullOrEmpty(p.Name)) continue;
            if (GoogleExerciseTypes.Of(e.ExerciseType) is not { } kind) continue;

            var elapsed = (int)Math.Max(0, (interval.EndTime - interval.StartTime).TotalSeconds);
            var moving = e.ActiveDuration is { } d && d.EndsWith('s')
                && double.TryParse(d[..^1], NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds) ? (int)seconds : elapsed;
            if (elapsed <= 0 && moving <= 0) continue;

            var metrics = e.MetricsSummary;
            var name = string.IsNullOrWhiteSpace(e.DisplayName) ? kind.Exercise : e.DisplayName.Trim();
            var activity = new SourceActivity(p.Name[(p.Name.LastIndexOf('/') + 1)..], name, kind.Exercise, interval.StartTime.UtcDateTime,
                elapsed, moving, (metrics?.DistanceMillimeters ?? 0) / 1000d);
            sessions.Add(new GoogleExerciseSession(activity, kind.Category,
                metrics?.AverageHeartRateBeatsPerMinute is > 0 and <= 300 ? (int)metrics.AverageHeartRateBeatsPerMinute : null,
                metrics?.CaloriesKcal is > 0 ? (int)Math.Round(metrics.CaloriesKcal.Value) : null));
        }
        return sessions;
    }

    internal static SleepRecord? ParseSleep(GoogleDataPoint point)
    {
        if (point.Sleep?.Interval is not { } interval || string.IsNullOrEmpty(point.Name)) return null;
        var startOffset = ParseOffset(interval.StartUtcOffset);
        var endOffset = ParseOffset(interval.EndUtcOffset);
        var stages = (point.Sleep.Stages ?? [])
            .Where(s => !string.IsNullOrEmpty(s.Type))
            .Select(s => new SleepStage(s.Type!, s.StartTime.ToOffset(startOffset), s.EndTime.ToOffset(endOffset)))
            .ToList();
        return new SleepRecord(point.Name[(point.Name.LastIndexOf('/') + 1)..],
            interval.StartTime.ToOffset(startOffset), interval.EndTime.ToOffset(endOffset), stages);
    }

    /// <summary>Google's nutrients (always in grams) by Bloom's catalog key and that key's unit: 1 for g, 1000 for mg, 1e6 for µg.</summary>
    private static readonly Dictionary<string, (string Key, decimal Factor)> NutrientKeys = new(StringComparer.Ordinal)
    {
        ["SUGAR"] = ("sugars", 1m),
        ["SATURATED_FAT"] = ("saturated", 1m),
        ["MONOUNSATURATED_FAT"] = ("monounsaturated", 1m),
        ["POLYUNSATURATED_FAT"] = ("polyunsaturated", 1m),
        ["TRANS_FAT"] = ("trans", 1m),
        ["CHOLESTEROL"] = ("cholesterol", 1000m),
        ["CAFFEINE"] = ("caffeine", 1000m),
        ["CALCIUM"] = ("calcium", 1000m),
        ["COPPER"] = ("copper", 1000m),
        ["IRON"] = ("iron", 1000m),
        ["MAGNESIUM"] = ("magnesium", 1000m),
        ["MANGANESE"] = ("manganese", 1000m),
        ["PHOSPHORUS"] = ("phosphorus", 1000m),
        ["POTASSIUM"] = ("potassium", 1000m),
        ["SELENIUM"] = ("selenium", 1_000_000m),
        ["SODIUM"] = ("sodium", 1000m),
        ["ZINC"] = ("zinc", 1000m),
        ["VITAMIN_A"] = ("vitamin_a", 1_000_000m),
        ["THIAMIN"] = ("b1_thiamine", 1000m),
        ["RIBOFLAVIN"] = ("b2_riboflavin", 1000m),
        ["NIACIN"] = ("b3_niacin", 1000m),
        ["PANTOTHENIC_ACID"] = ("b5_pantothenic_acid", 1000m),
        ["VITAMIN_B6"] = ("b6_pyridoxine", 1000m),
        ["VITAMIN_B12"] = ("b12_cobalamin", 1_000_000m),
        ["FOLATE"] = ("folate", 1_000_000m),
        ["VITAMIN_C"] = ("vitamin_c", 1000m),
        ["VITAMIN_D"] = ("vitamin_d", 1_000_000m),
        ["VITAMIN_E"] = ("vitamin_e", 1000m),
        ["VITAMIN_K"] = ("vitamin_k", 1_000_000m),
    };

    internal static NutritionRecord? ParseNutrition(GoogleDataPoint point)
    {
        if (point.NutritionLog is not { Interval: { } interval } log || string.IsNullOrEmpty(point.Name)) return null;
        var grams = (log.Nutrients ?? [])
            .Where(n => n.Nutrient is not null && n.Quantity?.Grams is >= 0)
            .GroupBy(n => n.Nutrient!)
            .ToDictionary(g => g.Key, g => (decimal)g.First().Quantity!.Grams!.Value, StringComparer.Ordinal);
        decimal? Grams(string nutrient) => grams.TryGetValue(nutrient, out var g) ? Math.Round(g, 2) : null;

        var protein = Grams("PROTEIN");
        decimal? carbs = log.TotalCarbohydrate?.Grams is { } c ? Math.Round((decimal)c, 2) : Grams("CARBOHYDRATES");
        decimal? fat = log.TotalFat?.Grams is { } f ? Math.Round((decimal)f, 2) : null;
        // Energy as logged; without it, worked out from the macros (Atwater 4/4/9).
        var kcal = log.Energy?.Kcal is { } k ? (decimal)k : (protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fat ?? 0) * 9;
        var other = grams
            .Where(g => NutrientKeys.ContainsKey(g.Key))
            .ToDictionary(g => NutrientKeys[g.Key].Key, g => Math.Round(g.Value * NutrientKeys[g.Key].Factor, 2), StringComparer.Ordinal);
        var serving = log.Serving is { Amount: > 0 } s && !string.IsNullOrWhiteSpace(s.FoodMeasurementUnitDisplayName) ? s : null;
        return new NutritionRecord(
            point.Name[(point.Name.LastIndexOf('/') + 1)..],
            interval.StartTime.ToOffset(ParseOffset(interval.StartUtcOffset)),
            string.IsNullOrWhiteSpace(log.FoodDisplayName) ? null : log.FoodDisplayName.Trim(),
            serving?.FoodMeasurementUnitDisplayName, serving is null ? null : (decimal)serving.Amount!.Value,
            Math.Round(kcal, 1), protein, carbs, fat, Grams("DIETARY_FIBER"), other);
    }

    /// <summary>A protobuf Duration as JSON ("3600s", "-18000s", "19800.000s"), rounded to whole minutes.</summary>
    internal static TimeSpan ParseOffset(string? duration)
    {
        if (string.IsNullOrWhiteSpace(duration) || !duration.EndsWith('s')) return TimeSpan.Zero;
        return double.TryParse(duration[..^1], NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds)
            ? TimeSpan.FromMinutes(Math.Round(seconds / 60))
            : TimeSpan.Zero;
    }

    // ── Plumbing ─────────────────────────────────────────────────────────────────────────────────────

    private async Task<List<GoogleDataPoint>> List(string accessToken, string dataType, string filter, int pageSize, CancellationToken ct)
    {
        var points = new List<GoogleDataPoint>();
        string? pageToken = null;
        var page = 0;
        do
        {
            var url = $"{BaseUrl}/users/me/dataTypes/{dataType}/dataPoints?pageSize={pageSize}&filter={Uri.EscapeDataString(filter)}";
            if (pageToken is not null) url += $"&pageToken={Uri.EscapeDataString(pageToken)}";
            using var response = await SendWaitingOutQuota(() => Get(accessToken, url), ct);
            await EnsureSuccess(response, dataType, ct);
            var result = await Read<GoogleListDataPointsResponse>(response, ct);
            points.AddRange(result.DataPoints ?? []);
            pageToken = result.NextPageToken;
        } while (!string.IsNullOrEmpty(pageToken) && ++page < MaxPages);
        return points;
    }

    /// <summary>A long history import can hit the per-minute quota: wait as long as Google asks and try again.</summary>
    /// <param name="request">Makes the request: one can't be sent twice.</param>
    private async Task<HttpResponseMessage> SendWaitingOutQuota(Func<HttpRequestMessage> request, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            using var message = request();
            var response = await http.SendAsync(message, ct);
            if (response.StatusCode != HttpStatusCode.TooManyRequests || attempt == 5) return response;
            var wait = response.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(30);
            response.Dispose();
            await Task.Delay(wait, ct);
        }
    }

    private static HttpRequestMessage PostRollUp(string accessToken, string dataType, GoogleDailyRollUpRequest body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/users/me/dataTypes/{dataType}/dataPoints:dailyRollUp")
        {
            Content = JsonContent.Create(body, options: Json),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return request;
    }

    private static HttpRequestMessage Get(string accessToken, string url)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return request;
    }

    private static async Task<T> Read<T>(HttpResponseMessage response, CancellationToken ct) =>
        await response.Content.ReadFromJsonAsync<T>(Json, ct) ?? throw new InvalidOperationException($"Google Health sent an empty {typeof(T).Name}.");

    /// <summary>Google's error body names the problem (missing scope, unlinked account, quota); log it before failing.</summary>
    private async Task EnsureSuccess(HttpResponseMessage response, string what, CancellationToken ct)
    {
        if (response.IsSuccessStatusCode) return;
        logger.LogWarning("Google Health {What} request failed with {Status}: {Body}", what, (int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        throw new HealthSourceApiException($"Google Health {what} request failed with {(int)response.StatusCode}.");
    }

    private static GoogleHealthTokens ToTokens(GoogleTokenResponse t) =>
        new(t.AccessToken, t.RefreshToken, DateTime.UtcNow.AddSeconds(t.ExpiresIn),
            (t.Scope ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries));

    private static string Rfc3339(DateTimeOffset t) => t.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
}
