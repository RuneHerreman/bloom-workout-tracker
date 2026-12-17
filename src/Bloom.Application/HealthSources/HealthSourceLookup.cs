using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;

namespace Bloom.Application.HealthSources;

public static class HealthSourceLookup
{
    /// <summary>The health source registered under <paramref name="name"/>.</summary>
    public static IHealthDataSource Named(this IEnumerable<IHealthDataSource> sources, string name) =>
        sources.FirstOrDefault(s => s.Name == name)
        ?? throw new InvalidOperationException($"No health data source '{name}' is registered");

    /// <summary>
    /// Where a source's records are stored as coming from. The stored value is an enum with one member per vendor for now,
    /// so these are the only places that name them; an open source id would replace them.
    /// </summary>
    public static BodyMeasurementSource BodyOrigin(this HealthDataSource origin) => origin switch
    {
        HealthDataSource.GoogleHealth => BodyMeasurementSource.GoogleHealth,
        HealthDataSource.AppleHealth => BodyMeasurementSource.AppleHealth,
        _ => throw new NotSupportedException($"{origin} has no body measurement origin."),
    };

    public static HeartRateSource HeartRateOrigin(this HealthDataSource origin) =>
        origin.TryHeartRateOrigin() ?? throw new NotSupportedException($"{origin} has no heart-rate origin.");

    /// <summary>The route-side name of a source of stored heart rate; null for one a route can't borrow from (yet).</summary>
    public static HeartRateSource? TryHeartRateOrigin(this HealthDataSource origin) => origin switch
    {
        HealthDataSource.GoogleHealth => HeartRateSource.GoogleHealth,
        _ => null,
    };
}
