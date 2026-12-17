using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Routes.ValueObjects;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.OpenMeteo;

/// <summary>
/// Open-Meteo (free, no key, CC BY 4.0). Coordinates leave rounded to one decimal (about 10 km), never the exact start,
/// and nothing about the person goes along.
/// </summary>
public sealed class OpenMeteoClient(HttpClient http, IOptions<OpenMeteoOptions> options, TimeProvider time, ILogger<OpenMeteoClient> logger)
    : IWeatherProvider
{
    private const string Hourly = "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation";
    /// <summary>The forecast API also holds about three months of past weather.</summary>
    private const int RecentDays = 80;

    public async Task<WeatherLookup> At(double latitude, double longitude, DateTime atUtc, CancellationToken ct = default)
    {
        var o = options.Value;
        if (!o.Enabled) return new WeatherLookup(false, null);

        var day = atUtc.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var url = string.Create(CultureInfo.InvariantCulture,
            $"{(atUtc > time.GetUtcNow().UtcDateTime.AddDays(-RecentDays) ? o.ForecastUrl : o.ArchiveUrl)}?latitude={Math.Round(latitude, 1):0.0}&longitude={Math.Round(longitude, 1):0.0}&start_date={day}&end_date={day}&hourly={Hourly}&wind_speed_unit=ms&timezone=GMT");
        try
        {
            var body = await http.GetFromJsonAsync<Response>(url, ct);
            return new WeatherLookup(true, Read(body?.Hourly, atUtc.Hour));
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
        {
            logger.LogWarning("Open-Meteo couldn't be asked: {Reason}", ex.Message);
            return new WeatherLookup(false, null);
        }
    }

    /// <summary>The values of that hour of the (GMT) day; null when any is missing.</summary>
    private static RouteWeather? Read(HourlyData? h, int hour)
    {
        static double? Value(double?[]? series, int i) => series is not null && i < series.Length ? series[i] : null;
        return h is not null
               && Value(h.Temperature, hour) is { } temperature && Value(h.Apparent, hour) is { } apparent
               && Value(h.Humidity, hour) is { } humidity && Value(h.WindSpeed, hour) is { } wind
               && Value(h.WindDirection, hour) is { } direction && Value(h.Precipitation, hour) is { } rain
            ? RouteWeather.Create(temperature, apparent, humidity, wind, direction, rain)
            : null;
    }

    private sealed record Response(HourlyData? Hourly);

    private sealed record HourlyData(
        [property: JsonPropertyName("temperature_2m")] double?[]? Temperature,
        [property: JsonPropertyName("apparent_temperature")] double?[]? Apparent,
        [property: JsonPropertyName("relative_humidity_2m")] double?[]? Humidity,
        [property: JsonPropertyName("wind_speed_10m")] double?[]? WindSpeed,
        [property: JsonPropertyName("wind_direction_10m")] double?[]? WindDirection,
        [property: JsonPropertyName("precipitation")] double?[]? Precipitation);
}
