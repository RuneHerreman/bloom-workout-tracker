namespace Bloom.Domain.Health;

/// <summary>Where a health record came from. Priority between sources lives in <see cref="HealthSourcePriority"/>.</summary>
public enum HealthDataSource
{
    Manual,
    Ingest,
    GoogleHealth,
    HealthConnect,
    AppleHealth,
    Garmin,
    Polar,
    Oura,
    Whoop,
    Fitbit,
    FileImport
}
