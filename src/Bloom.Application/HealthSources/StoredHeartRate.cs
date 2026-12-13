using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;

namespace Bloom.Application.HealthSources;

/// <summary>The heart rate Bloom already stored from a health source, for one stretch of time: no request to the source.</summary>
public static class StoredHeartRate
{
    /// <summary>
    /// The samples between <paramref name="fromUtc"/> and <paramref name="toUtc"/> from the preferred source a route can
    /// borrow from (<see cref="HealthSourcePriority"/>); null when none has any.
    /// </summary>
    public static async Task<(HeartRateSource Source, IReadOnlyList<HeartRateSample> Samples)?> Between(
        IUnitOfWork uow, UserId userId, DateTime fromUtc, DateTime toUtc, CancellationToken ct)
    {
        var repo = uow.Repo<IHeartRateDayRepository>();
        var days = new List<HeartRateDay>();
        for (var d = DateOnly.FromDateTime(fromUtc); d <= DateOnly.FromDateTime(toUtc); d = d.AddDays(1))
            days.AddRange(await repo.OnDate(userId, d, ct));
        var usable = days.Where(d => d.Source.TryHeartRateOrigin() is not null).ToList();
        if (usable.Count == 0) return null;

        var source = usable.MinBy(d => HealthSourcePriority.Rank(d.Source))!.Source;
        var samples = usable
            .Where(d => d.Source == source)
            .SelectMany(d => d.Samples.OffsetsS.Zip(d.Samples.Bpm, (s, bpm) =>
                new HeartRateSample(new DateTimeOffset(d.Date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddSeconds(s), TimeSpan.Zero), bpm)))
            .Where(s => s.Time.UtcDateTime >= fromUtc && s.Time.UtcDateTime <= toUtc)
            .ToList();
        return samples.Count == 0 ? null : (source.HeartRateOrigin(), samples);
    }
}
