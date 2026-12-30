using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.GoogleHealth;

/// <summary>The Google Health adapter against API responses: parsing, paging, window splitting and request shapes.</summary>
public sealed class GoogleHealthApiClientTests
{
    /// <summary>Answers by URL (first matching key wins, consumed in order) and records every request.</summary>
    private sealed class RouteHandler : HttpMessageHandler
    {
        private readonly List<(string UrlPart, HttpStatusCode Status, string Json)> _routes = [];
        public List<(HttpMethod Method, string Url, string Body, string? Auth)> Requests { get; } = [];

        public RouteHandler On(string urlPart, string json, HttpStatusCode status = HttpStatusCode.OK)
        {
            _routes.Add((urlPart, status, json));
            return this;
        }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var url = request.RequestUri!.ToString();
            Requests.Add((request.Method, Uri.UnescapeDataString(url), request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct),
                request.Headers.Authorization?.ToString()));
            var i = _routes.FindIndex(r => url.Contains(r.UrlPart, StringComparison.Ordinal));
            if (i < 0) return new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent("{}") };
            var route = _routes[i];
            if (_routes.Count(r => r.UrlPart == route.UrlPart) > 1) _routes.RemoveAt(i);
            return new HttpResponseMessage(route.Status) { Content = new StringContent(route.Json, Encoding.UTF8, "application/json") };
        }
    }

    private static GoogleHealthOptions Options(bool webhooks = false, string keyPath = "") => new()
    {
        ClientId = "client-id",
        ClientSecret = "client-secret",
        RedirectUri = "https://bloom.example/api/google-health/callback",
        WebhooksEnabled = webhooks,
        ProjectNumber = "123456",
        SubscriberId = "bloom",
        WebhookSecret = "0123456789abcdef",
        ServiceAccountKeyPath = keyPath,
    };

    private static GoogleHealthApiClient Client(RouteHandler handler, GoogleHealthOptions? options = null)
    {
        var o = Microsoft.Extensions.Options.Options.Create(options ?? Options());
        return new GoogleHealthApiClient(new HttpClient(handler), o, new GoogleServiceAccountToken(new HttpClient(handler), o, TimeProvider.System),
            NullLogger<GoogleHealthApiClient>.Instance);
    }

    [Fact]
    public void The_consent_url_asks_for_offline_access_and_every_read_scope()
    {
        var url = Uri.UnescapeDataString(Client(new RouteHandler()).BuildAuthUrl("st"));

        Assert.StartsWith("https://accounts.google.com/o/oauth2/v2/auth?", url, StringComparison.Ordinal);
        Assert.Contains("access_type=offline", url, StringComparison.Ordinal);
        Assert.Contains("googlehealth.sleep.readonly", url, StringComparison.Ordinal);
        Assert.Contains("googlehealth.activity_and_fitness.readonly", url, StringComparison.Ordinal);
        Assert.Contains("googlehealth.health_metrics_and_measurements.readonly", url, StringComparison.Ordinal);
        Assert.Contains("state=st", url, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_code_exchange_missing_a_scope_is_flagged_and_looks_up_no_identity()
    {
        var handler = new RouteHandler().On("oauth2.googleapis.com/token", GoogleHealthResponses.Token);

        var account = await Client(handler).ExchangeCode("the-code");

        Assert.True(account.MissingPermissions);
        Assert.Equal(("ya29.access", "1//refresh"), (account.Tokens.AccessToken, account.Tokens.RefreshToken));
        Assert.InRange(account.Tokens.ExpiresAt, DateTime.UtcNow.AddMinutes(58), DateTime.UtcNow.AddMinutes(61));
        Assert.Contains("grant_type=authorization_code", handler.Requests[0].Body, StringComparison.Ordinal);
        Assert.Single(handler.Requests);
    }

    [Fact]
    public async Task A_code_exchange_with_every_scope_links_the_health_user()
    {
        var all = GoogleHealthResponses.Token.Replace("googlehealth.sleep.readonly", "googlehealth.sleep.readonly https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly");
        var handler = new RouteHandler().On("oauth2.googleapis.com/token", all).On("/users/me/identity", GoogleHealthResponses.Identity);

        var account = await Client(handler).ExchangeCode("the-code");

        Assert.False(account.MissingPermissions);
        Assert.Equal("a1b2c3-google-user", account.ExternalAccountId);
        Assert.Equal("Bearer ya29.access", handler.Requests[1].Auth);
    }

    [Fact]
    public async Task A_refused_refresh_is_null_rather_than_an_error()
    {
        var handler = new RouteHandler().On("oauth2.googleapis.com/token", """{"error":"invalid_grant"}""", HttpStatusCode.BadRequest);

        Assert.Null(await Client(handler).TryRefreshToken("stale"));
    }

    [Fact]
    public async Task Heart_rate_samples_are_read_for_the_asked_window_and_bad_values_dropped()
    {
        var handler = new RouteHandler().On("dataTypes/heart-rate/dataPoints", """
            {"dataPoints":[
              {"name":"users/me/dataTypes/heart-rate/dataPoints/b","heartRate":{"sampleTime":{"physicalTime":"2026-10-04T08:00:05Z","utcOffset":"7200s"},"beatsPerMinute":"131"}},
              {"name":"users/me/dataTypes/heart-rate/dataPoints/a","heartRate":{"sampleTime":{"physicalTime":"2026-10-04T08:00:00Z"},"beatsPerMinute":"128"}},
              {"name":"users/me/dataTypes/heart-rate/dataPoints/c","heartRate":{"sampleTime":{"physicalTime":"2026-10-04T08:00:10Z"},"beatsPerMinute":"0"}},
              {"name":"users/me/dataTypes/heart-rate/dataPoints/d","heartRate":{"beatsPerMinute":"140"}}
            ]}
            """);

        var samples = await Client(handler).GetHeartRate("tok",
            new DateTimeOffset(2026, 10, 4, 8, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 10, 4, 8, 35, 0, TimeSpan.Zero));

        Assert.Equal([128, 131], samples.Select(s => s.Bpm)); // oldest first; zero and time-less samples dropped
        var url = handler.Requests[0].Url;
        Assert.Contains("heart_rate.sample_time.physical_time >= \"2026-10-04T08:00:00Z\"", url);
        Assert.Contains("heart_rate.sample_time.physical_time < \"2026-10-04T08:35:00Z\"", url);
        Assert.Equal("Bearer tok", handler.Requests[0].Auth);
    }

    [Fact]
    public async Task Exercise_sessions_become_activities_with_their_numbers_and_chores_are_left_out()
    {
        // Shaped like Google's documented example: int64 values arrive as strings, distance in millimetres, duration as "1800s".
        var handler = new RouteHandler().On("dataTypes/exercise/dataPoints", """
            {"dataPoints":[
              {"name":"users/me/dataTypes/exercise/dataPoints/111","exercise":{
                "interval":{"startTime":"2026-04-20T08:00:00Z","startUtcOffset":"7200s","endTime":"2026-04-20T08:35:00Z","endUtcOffset":"7200s"},
                "exerciseType":"RUNNING","displayName":"Run","activeDuration":"1800s",
                "metricsSummary":{"caloriesKcal":380.4,"distanceMillimeters":5000000,"steps":"6200","averageHeartRateBeatsPerMinute":"148"}}},
              {"name":"users/me/dataTypes/exercise/dataPoints/222","exercise":{
                "interval":{"startTime":"2026-04-20T17:00:00Z","endTime":"2026-04-20T17:55:00Z"},"exerciseType":"WEIGHTLIFTING","displayName":"Weights"}},
              {"name":"users/me/dataTypes/exercise/dataPoints/333","exercise":{
                "interval":{"startTime":"2026-04-20T10:00:00Z","endTime":"2026-04-20T11:00:00Z"},"exerciseType":"GARDENING","displayName":"Garden"}},
              {"name":"users/me/dataTypes/exercise/dataPoints/444","exercise":{"exerciseType":"RUNNING"}}
            ]}
            """);

        var sessions = await Client(handler).GetExercises("tok", new DateOnly(2026, 4, 20), new DateOnly(2026, 4, 21));

        Assert.Equal(["111", "222"], sessions.Select(s => s.Activity.Id));
        var run = sessions[0];
        Assert.Equal(("Outdoor Run", "running", "Run"), (run.Activity.Exercise, run.Category, run.Activity.Name));
        Assert.Equal(new DateTime(2026, 4, 20, 8, 0, 0, DateTimeKind.Utc), run.Activity.StartedAt);
        Assert.Equal((2100, 1800, 5000d), (run.Activity.ElapsedSeconds, run.Activity.MovingSeconds, run.Activity.DistanceMeters));
        Assert.Equal((148, 380), (run.AvgHeartRate, run.Kcal));
        Assert.Equal(("Weight Training", "strength", 3300, null), (sessions[1].Activity.Exercise, sessions[1].Category, sessions[1].Activity.MovingSeconds, sessions[1].AvgHeartRate));
        // Exercises can only be filtered by their local start date, a day range per request.
        Assert.Contains("exercise.interval.civil_start_time >= \"2026-04-20\" AND exercise.interval.civil_start_time < \"2026-04-21\"", handler.Requests[0].Url);
    }

    [Fact]
    public async Task Weight_and_body_fat_are_read_in_kilos_and_percent_at_the_persons_local_time()
    {
        var handler = new RouteHandler()
            .On("dataTypes/weight/dataPoints", """{"dataPoints":[{"name":"x/a","weight":{"sampleTime":{"physicalTime":"2026-12-01T23:30:00Z","utcOffset":"3600s"},"weightGrams":82500}},{"name":"x/b","weight":{"sampleTime":{"physicalTime":"2026-12-01T06:00:00Z"},"weightGrams":0}}]}""")
            .On("dataTypes/body-fat/dataPoints", """{"dataPoints":[{"name":"x/c","bodyFat":{"sampleTime":{"physicalTime":"2026-12-01T06:00:00Z","utcOffset":"3600s"},"percentage":18.44}}]}""");
        var client = Client(handler);
        var from = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

        var weight = Assert.Single(await client.GetWeights("tok", from, from.AddDays(2)));
        var fat = Assert.Single(await client.GetBodyFat("tok", from, from.AddDays(2)));

        Assert.Equal(82.5m, weight.Kg);
        Assert.Equal(new DateOnly(2026, 12, 1).AddDays(1), DateOnly.FromDateTime(weight.Time.DateTime)); // 23:30 UTC is already the next day at +01:00
        Assert.Equal(18.4m, fat.Percent);
        Assert.Contains("weight.sample_time.physical_time >= \"2026-12-01T00:00:00Z\"", handler.Requests[0].Url);
        Assert.Contains("body_fat.sample_time.physical_time", handler.Requests[1].Url);
    }

    [Fact]
    public async Task Food_from_the_nutrition_log_keeps_its_macros_micros_in_bloom_units_and_local_time()
    {
        var handler = new RouteHandler()
            .On("dataTypes/nutrition-log/dataPoints", """
                {"dataPoints":[
                  {"name":"users/me/dataTypes/nutrition-log/dataPoints/n1","dataSource":{"platform":"HEALTH_CONNECT"},
                   "nutritionLog":{"interval":{"startTime":"2026-12-01T23:30:00Z","startUtcOffset":"3600s","endTime":"2026-12-01T23:31:00Z","endUtcOffset":"3600s"},
                     "energy":{"kcal":305},"totalCarbohydrate":{"grams":62},"totalFat":{"grams":2.1},
                     "nutrients":[{"nutrient":"PROTEIN","quantity":{"grams":9}},{"nutrient":"DIETARY_FIBER","quantity":{"grams":4.4}},
                                  {"nutrient":"SODIUM","quantity":{"grams":0.45}},{"nutrient":"VITAMIN_D","quantity":{"grams":0.0000025}},
                                  {"nutrient":"SUGAR","quantity":{"grams":3}}],
                     "serving":{"amount":2,"foodMeasurementUnitDisplayName":"slice"},"foodDisplayName":"Tijger brood"}},
                  {"name":"users/me/dataTypes/nutrition-log/dataPoints/n2",
                   "nutritionLog":{"interval":{"startTime":"2026-12-01T12:00:00Z","endTime":"2026-12-01T12:00:00Z"},
                     "nutrients":[{"nutrient":"PROTEIN","quantity":{"grams":20}}],"totalFat":{"grams":5}}}
                ]}
                """);
        var from = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

        var food = await Client(handler).GetNutrition("tok", from, from.AddDays(2));

        Assert.Equal(2, food.Count);
        var lunch = food[0];
        Assert.Equal(("n2", null, 125m), (lunch.Id, lunch.Name, lunch.Kcal)); // no energy given: 20 g protein × 4 + 5 g fat × 9
        var bread = food[1];
        Assert.Equal(("n1", "Tijger brood", "slice", 2m), (bread.Id, bread.Name, bread.ServingName, bread.ServingCount));
        Assert.Equal((305m, 9m, 62m, 2.1m, 4.4m), (bread.Kcal, bread.ProteinG!.Value, bread.CarbsG!.Value, bread.FatG!.Value, bread.FibreG!.Value));
        Assert.Equal(new DateOnly(2026, 12, 2), DateOnly.FromDateTime(bread.Time.DateTime)); // 23:30 UTC is the next day at +01:00
        Assert.Equal(new Dictionary<string, decimal> { ["sodium"] = 450m, ["vitamin_d"] = 2.5m, ["sugars"] = 3m }, bread.Other);
        Assert.Contains("nutrition_log.interval.civil_start_time >= \"2026-12-01\"", handler.Requests[0].Url);
    }

    [Fact]
    public void Food_access_is_asked_for_but_not_required()
    {
        var client = Client(new RouteHandler());

        Assert.Contains("googlehealth.nutrition.readonly", Uri.UnescapeDataString(client.BuildAuthUrl("st")), StringComparison.Ordinal);
        Assert.DoesNotContain(client.RequiredScopes, s => s.Contains("nutrition", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Daily_oxygen_respiratory_rate_and_vo2_max_read_their_own_fields()
    {
        var handler = new RouteHandler()
            .On("daily-oxygen-saturation/dataPoints", """{"dataPoints":[{"dailyOxygenSaturation":{"date":{"year":2026,"month":12,"day":1},"averagePercentage":96.24}}]}""")
            .On("daily-respiratory-rate/dataPoints", """{"dataPoints":[{"dailyRespiratoryRate":{"date":{"year":2026,"month":12,"day":1},"breathsPerMinute":14.06}}]}""")
            .On("daily-vo2-max/dataPoints", """{"dataPoints":[{"dailyVo2Max":{"date":{"year":2026,"month":12,"day":1},"vo2Max":47.3}},{"dailyVo2Max":{"date":{"year":2026,"month":12,"day":2},"vo2Max":0}}]}""");
        var client = Client(handler);
        var (from, to) = (new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 8));

        Assert.Equal(96.2m, Assert.Single(await client.GetDailyOxygenSaturation("tok", from, to)).Value);
        Assert.Equal(14.1m, Assert.Single(await client.GetDailyRespiratoryRate("tok", from, to)).Value);
        var vo2 = Assert.Single(await client.GetDailyVo2Max("tok", from, to));
        Assert.Equal((new DateOnly(2026, 12, 1), 47.3m), (vo2.Date, vo2.Value));
        Assert.Contains("daily_vo2_max.date >= \"2026-12-01\"", handler.Requests[2].Url);
    }

    [Fact]
    public async Task Daily_steps_follow_page_tokens_and_skip_days_without_a_count()
    {
        var handler = new RouteHandler()
            .On("steps/dataPoints:dailyRollUp", GoogleHealthResponses.StepsRollUpPage1)
            .On("steps/dataPoints:dailyRollUp", GoogleHealthResponses.StepsRollUpPage2);

        var days = await Client(handler).GetDailySteps("tok", new DateOnly(2026, 3, 7), new DateOnly(2026, 3, 11));

        Assert.Equal([new(new(2026, 3, 7), 10432), new(new(2026, 3, 8), 8120), new(new(2026, 3, 9), 0)], days);
        Assert.Equal(2, handler.Requests.Count);
        Assert.Contains("\"pageToken\":\"page-2\"", handler.Requests[1].Body, StringComparison.Ordinal);
        using var body = JsonDocument.Parse(handler.Requests[0].Body);
        Assert.Equal(7, body.RootElement.GetProperty("range").GetProperty("start").GetProperty("date").GetProperty("day").GetInt32());
        Assert.Equal(1, body.RootElement.GetProperty("windowSizeDays").GetInt32());
    }

    [Fact]
    public async Task Active_minutes_are_split_by_level_and_a_day_without_any_is_no_day_of_zero()
    {
        var handler = new RouteHandler().On("active-minutes/dataPoints:dailyRollUp", GoogleHealthResponses.ActiveMinutesRollUp);

        var days = await Client(handler).GetDailyActiveMinutes("tok", new DateOnly(2026, 3, 7), new DateOnly(2026, 3, 11));

        Assert.Equal([new(new(2026, 3, 7), 210, 25, 12), new(new(2026, 3, 8), 95, 0, 0)], days);
    }

    [Theory]
    [InlineData(false, 90, 3)]
    [InlineData(true, 14, 15)]
    public async Task A_long_range_is_asked_in_windows_the_data_type_allows(bool activeMinutes, int most, int requests)
    {
        var handler = new RouteHandler().On("dailyRollUp", """{"rollupDataPoints":[]}""");
        var (from, to) = (new DateOnly(2026, 1, 1), new DateOnly(2026, 1, 1).AddDays(200));

        if (activeMinutes) await Client(handler).GetDailyActiveMinutes("tok", from, to);
        else await Client(handler).GetDailySteps("tok", from, to);

        Assert.Equal(requests, handler.Requests.Count);
        Assert.All(handler.Requests, r => Assert.InRange(JsonElement.Parse(r.Body).GetProperty("pageSize").GetInt32(), 1, most));
        var ranges = handler.Requests.Select(r => JsonElement.Parse(r.Body).GetProperty("range")).Select(r =>
            (Day(r.GetProperty("start")), Day(r.GetProperty("end")))).ToList();
        Assert.All(ranges, r => Assert.InRange(r.Item2.DayNumber - r.Item1.DayNumber, 1, most));
        Assert.Equal(new DateOnly(2026, 1, 1).AddDays(200), ranges[^1].Item2);

        static DateOnly Day(JsonElement e) => new(
            e.GetProperty("date").GetProperty("year").GetInt32(), e.GetProperty("date").GetProperty("month").GetInt32(), e.GetProperty("date").GetProperty("day").GetInt32());
    }

    [Fact]
    public async Task Sleep_is_read_with_its_offset_and_stages_and_filtered_by_end_time()
    {
        var handler = new RouteHandler().On("dataTypes/sleep/dataPoints", GoogleHealthResponses.Sleep);

        var records = await Client(handler).GetSleep("tok",
            new DateTimeOffset(2026, 3, 7, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 3, 9, 0, 0, 0, TimeSpan.Zero));

        var night = Assert.Single(records); // the record without an interval is skipped
        Assert.Equal("4815162342", night.Id);
        Assert.Equal(new DateTimeOffset(2026, 3, 8, 6, 45, 0, TimeSpan.FromHours(1)), night.End);
        Assert.Equal(TimeSpan.FromHours(1), night.End.Offset);
        Assert.Equal(["LIGHT", "DEEP", "AWAKE", "REM"], night.Stages.Select(s => s.Type));
        Assert.Contains("sleep.interval.end_time >= \"2026-03-07T00:00:00Z\" AND sleep.interval.end_time < \"2026-03-09T00:00:00Z\"",
            handler.Requests[0].Url, StringComparison.Ordinal);
        Assert.Contains("pageSize=25", handler.Requests[0].Url, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Resting_heart_rate_and_hrv_are_read_per_local_day()
    {
        var handler = new RouteHandler()
            .On("daily-resting-heart-rate", GoogleHealthResponses.RestingHeartRate)
            .On("daily-heart-rate-variability", GoogleHealthResponses.Hrv);
        var client = Client(handler);

        var rhr = await client.GetDailyRestingHeartRate("tok", new DateOnly(2026, 3, 7), new DateOnly(2026, 3, 10));
        var hrv = await client.GetDailyHrv("tok", new DateOnly(2026, 3, 7), new DateOnly(2026, 3, 10));

        Assert.Equal([new(new(2026, 3, 7), 54m), new(new(2026, 3, 8), 52m)], rhr);
        // The average when there is one, else the deep-sleep RMSSD; a day with neither is left out.
        Assert.Equal([new(new(2026, 3, 7), 61.4m), new(new(2026, 3, 8), 70.0m)], hrv);
        // The live API rejects the camelCase type name in filters (INVALID_DATA_POINT_FILTER_DATA_TYPE_RESTRICTION).
        Assert.Contains("daily_resting_heart_rate.date >= \"2026-03-07\" AND daily_resting_heart_rate.date < \"2026-03-10\"", handler.Requests[0].Url, StringComparison.Ordinal);
        Assert.Contains("daily_heart_rate_variability.date >= \"2026-03-07\" AND daily_heart_rate_variability.date < \"2026-03-10\"", handler.Requests[1].Url, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Without_webhooks_subscribing_does_nothing()
    {
        var handler = new RouteHandler();

        Assert.Null(await Client(handler).Subscribe("hu", "bloom-sub"));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Subscribing_uses_the_project_token_and_names_the_person_and_data_types()
    {
        var keyPath = WriteServiceAccountKey();
        var handler = new RouteHandler()
            .On("oauth2.googleapis.com/token", """{"access_token":"project-token","expires_in":3600}""")
            .On("/subscriptions", """{}""");

        var id = await Client(handler, Options(webhooks: true, keyPath)).Subscribe("hu-1", "bloom-sub");

        Assert.Equal("bloom-sub", id);
        var create = handler.Requests.Single(r => r.Url.Contains("/subscriptions", StringComparison.Ordinal));
        Assert.Contains("/v4/projects/123456/subscribers/bloom/subscriptions?subscriptionId=bloom-sub", create.Url, StringComparison.Ordinal);
        Assert.Equal("Bearer project-token", create.Auth);
        Assert.Contains("\"user\":\"users/hu-1\"", create.Body, StringComparison.Ordinal);
        Assert.Contains("\"daily-heart-rate-variability\"", create.Body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Unsubscribing_from_a_subscription_that_is_already_gone_is_fine()
    {
        var keyPath = WriteServiceAccountKey();
        var handler = new RouteHandler()
            .On("oauth2.googleapis.com/token", """{"access_token":"project-token","expires_in":3600}""")
            .On("/subscriptions/bloom-sub", "{}", HttpStatusCode.NotFound);

        await Client(handler, Options(webhooks: true, keyPath)).Unsubscribe("bloom-sub");

        Assert.Contains(handler.Requests, r => r.Method == HttpMethod.Delete);
    }

    /// <summary>A throwaway service account key with a fresh RSA key, so the JWT assertion can be signed.</summary>
    private static string WriteServiceAccountKey()
    {
        using var rsa = RSA.Create(2048);
        var path = Path.Combine(Path.GetTempPath(), $"bloom-sa-{Guid.NewGuid():N}.json");
        File.WriteAllText(path, JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["client_email"] = "bloom@project.iam.gserviceaccount.com",
            ["private_key"] = rsa.ExportPkcs8PrivateKeyPem(),
            ["token_uri"] = "https://oauth2.googleapis.com/token",
        }));
        return path;
    }
}
