using Bloom.Domain.Health;

namespace Bloom.Application.Contracts.Ports;

/// <summary>What an export file holds, in the same shapes a connected <see cref="IHealthDataSource"/> returns.</summary>
public sealed record HealthArchive(
    IReadOnlyList<StepsDay> Steps,
    IReadOnlyList<SleepRecord> Sleep,
    IReadOnlyList<DailyHealthValue> RestingHeartRate,
    IReadOnlyList<DailyHealthValue> Hrv,
    IReadOnlyList<WeightSample> Weights,
    IReadOnlyList<BodyFatSample> BodyFat,
    IReadOnlyList<DailyHealthValue> RespiratoryRate);

/// <summary>An export file of another app that a person uploads once: Apple Health, Google Takeout.</summary>
public interface IHealthArchive
{
    /// <summary>Stable key ("apple-health"): names what to remove again.</summary>
    string Name { get; }
    /// <summary>What the person sees ("Apple Health").</summary>
    string DisplayName { get; }
    /// <summary>Where the records it brings are stored as coming from.</summary>
    HealthDataSource Origin { get; }

    /// <summary>
    /// The file's data, or null when it isn't this app's export. <paramref name="zone"/> places times the file stores
    /// without an offset. A damaged file throws <c>InvalidHealthRecordException</c>.
    /// </summary>
    Task<HealthArchive?> Read(Stream zip, TimeZoneInfo zone, CancellationToken ct = default);
}
