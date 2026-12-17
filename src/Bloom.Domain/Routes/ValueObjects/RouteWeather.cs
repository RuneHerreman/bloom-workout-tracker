using Bloom.Domain.Shared;

namespace Bloom.Domain.Routes.ValueObjects;

/// <summary>The weather at an activity's start: the hour it began in, at its start point to about 10 km.</summary>
public record RouteWeather : ValueObject
{
    public double TemperatureC { get; init; }
    public double ApparentTemperatureC { get; init; }
    public double HumidityPct { get; init; }
    public double WindSpeedMps { get; init; }
    /// <summary>Where the wind comes from, in degrees from north.</summary>
    public double WindDirectionDeg { get; init; }
    /// <summary>Rain, showers and snow (water equivalent) in that hour.</summary>
    public double PrecipitationMm { get; init; }

    private RouteWeather() { }

    public static RouteWeather Create(
        double temperatureC, double apparentTemperatureC, double humidityPct, double windSpeedMps, double windDirectionDeg, double precipitationMm)
    {
        if (!double.IsFinite(temperatureC) || !double.IsFinite(apparentTemperatureC))
            throw new ArgumentOutOfRangeException(nameof(temperatureC), "A temperature is a number.");
        if (humidityPct is not (>= 0 and <= 100)) throw new ArgumentOutOfRangeException(nameof(humidityPct), "Humidity is 0 to 100%.");
        if (windDirectionDeg is not (>= 0 and <= 360)) throw new ArgumentOutOfRangeException(nameof(windDirectionDeg), "A direction is 0 to 360 degrees.");
        if (!(windSpeedMps >= 0) || !(precipitationMm >= 0))
            throw new ArgumentOutOfRangeException(nameof(windSpeedMps), "Wind and precipitation are zero or more.");

        return new RouteWeather
        {
            TemperatureC = temperatureC,
            ApparentTemperatureC = apparentTemperatureC,
            HumidityPct = humidityPct,
            WindSpeedMps = windSpeedMps,
            WindDirectionDeg = windDirectionDeg,
            PrecipitationMm = precipitationMm,
        };
    }
}
