using System.Net;
using System.Text;
using System.Text.Json;
using Bloom.Infrastructure.OpenMeteo;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.OpenMeteo;

/// <summary>What leaves the server for Open-Meteo (#94), and what comes back.</summary>
public sealed class OpenMeteoClientTests
{
    private sealed class Handler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public List<Uri> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request.RequestUri!);
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }

    /// <summary>A day of hours; hour h is h degrees.</summary>
    private static string Day(double?[]? temperature = null)
    {
        static double[] All(double value) => [.. Enumerable.Repeat(value, 24)];
        return JsonSerializer.Serialize(new
        {
            hourly = new
            {
                temperature_2m = temperature ?? [.. Enumerable.Range(0, 24).Select(h => (double?)h)],
                apparent_temperature = All(6.5),
                relative_humidity_2m = All(70),
                wind_speed_10m = All(4.2),
                wind_direction_10m = All(225),
                precipitation = All(0.3),
            },
        });
    }

    private static OpenMeteoClient Client(Handler handler, bool enabled = true) =>
        new(new HttpClient(handler), Options.Create(new OpenMeteoOptions { Enabled = enabled }), TimeProvider.System, NullLogger<OpenMeteoClient>.Instance);

    [Fact]
    public async Task Only_coordinates_rounded_to_one_decimal_are_sent()
    {
        var handler = new Handler(HttpStatusCode.OK, Day());

        await Client(handler).At(51.054321, -3.768765, new DateTime(2024, 6, 1, 7, 40, 0, DateTimeKind.Utc));

        var query = Assert.Single(handler.Requests).Query;
        Assert.Contains("latitude=51.1&longitude=-3.8&", query);
        Assert.DoesNotContain("51.05", query);
        Assert.DoesNotContain("3.76", query);
    }

    [Fact]
    public async Task It_reads_the_hour_the_activity_started_in_from_the_archive_for_old_days()
    {
        var handler = new Handler(HttpStatusCode.OK, Day());

        var found = await Client(handler).At(51, 4, new DateTime(2024, 6, 1, 7, 40, 0, DateTimeKind.Utc));

        Assert.True(found.Reached);
        var w = found.Weather!;
        Assert.Equal((7d, 6.5, 70d, 4.2, 225d, 0.3),
            (w.TemperatureC, w.ApparentTemperatureC, w.HumidityPct, w.WindSpeedMps, w.WindDirectionDeg, w.PrecipitationMm));
        Assert.StartsWith("https://archive-api.open-meteo.com/", handler.Requests[0].ToString());
        Assert.Contains("start_date=2024-06-01&end_date=2024-06-01", handler.Requests[0].Query);
    }

    [Fact]
    public async Task Recent_days_come_from_the_forecast_api()
    {
        var handler = new Handler(HttpStatusCode.OK, Day());

        await Client(handler).At(51, 4, DateTime.UtcNow.AddDays(-2));

        Assert.StartsWith("https://api.open-meteo.com/", handler.Requests[0].ToString());
    }

    [Fact]
    public async Task An_hour_without_values_yet_is_no_weather()
    {
        var found = await Client(new Handler(HttpStatusCode.OK, Day(new double?[24]))).At(51, 4, DateTime.UtcNow);

        Assert.Equal((true, null), (found.Reached, found.Weather));
    }

    [Theory]
    [InlineData(HttpStatusCode.ServiceUnavailable, "{}")]
    [InlineData(HttpStatusCode.TooManyRequests, "{}")]
    [InlineData(HttpStatusCode.OK, "<html>")]
    public async Task A_provider_that_fails_is_reported_not_thrown(HttpStatusCode status, string body)
    {
        var found = await Client(new Handler(status, body)).At(51, 4, DateTime.UtcNow);

        Assert.Equal((false, null), (found.Reached, found.Weather));
    }

    [Fact]
    public async Task Switched_off_nothing_is_sent()
    {
        var handler = new Handler(HttpStatusCode.OK, Day());

        var found = await Client(handler, enabled: false).At(51, 4, DateTime.UtcNow);

        Assert.False(found.Reached);
        Assert.Empty(handler.Requests);
    }
}
