using Bloom.Domain.Shared;

namespace Bloom.Domain.Routes.ValueObjects;

/// <summary>
/// How long a route's moving time was spent in each of the five heart-rate zones, counted with the zone bounds named by
/// <see cref="Fingerprint"/>. The seconds add up to the route's moving time. <see cref="Seconds"/> is empty when the
/// route can't be counted (no heart rate, no clock); the record is kept anyway, so it isn't retried until the zones change.
/// </summary>
public record ZoneTimes : ValueObject
{
    public string Fingerprint { get; init; } = string.Empty;
    public double[] Seconds { get; init; } = [];

    private ZoneTimes() { }

    public static ZoneTimes Create(string fingerprint, IReadOnlyList<double> seconds)
    {
        Asserts.EnsureNotEmpty(fingerprint);
        if (seconds.Count is not (0 or 5)) throw new ArgumentException("Time in zone has one value per zone, or none.", nameof(seconds));
        if (seconds.Any(s => !double.IsFinite(s) || s < 0)) throw new ArgumentOutOfRangeException(nameof(seconds), "Time in a zone is zero or more.");
        return new ZoneTimes { Fingerprint = fingerprint, Seconds = [.. seconds] };
    }

    public bool IsEmpty => Seconds.Length == 0;
}
