using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Contracts.Ports;

/// <param name="Reached">False when the provider couldn't be asked (down, refusing, switched off): try again later.</param>
/// <param name="Weather">Null when it has nothing for that place and hour (yet).</param>
public sealed record WeatherLookup(bool Reached, RouteWeather? Weather);

/// <summary>Weather that has happened. The adapter only ever sends a coarse place (about 10 km) to the outside world.</summary>
public interface IWeatherProvider
{
    /// <summary>The weather in the hour of <paramref name="atUtc"/> around that point. Never throws for a provider failure.</summary>
    Task<WeatherLookup> At(double latitude, double longitude, DateTime atUtc, CancellationToken ct = default);
}
