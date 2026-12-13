using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

/// <summary>One day's heart rate without its samples: what a range of days needs.</summary>
public sealed record HeartRateDaySummary(DateOnly Date, HealthDataSource Source, int SampleCount, decimal AvgBpm, int MinBpm, int MaxBpm, DateTime UpdatedAt);

public interface IHeartRateDayRepository : IRepository<HeartRateDay, HeartRateDayId>
{
    /// <summary>The user's stored days of one source among <paramref name="dates"/>, samples included, so a re-import can replace them.</summary>
    Task<IReadOnlyList<HeartRateDay>> BySourceAndDates(UserId userId, HealthDataSource source, IReadOnlyCollection<DateOnly> dates, CancellationToken ct = default);

    /// <summary>Every day of one source, e.g. to delete what a disconnected app brought in.</summary>
    Task<IReadOnlyList<HeartRateDay>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default);

    /// <summary>The user's day from every source that reported it, samples included.</summary>
    Task<IReadOnlyList<HeartRateDay>> OnDate(UserId userId, DateOnly date, CancellationToken ct = default);

    /// <summary>Summaries of the user's days in [from, to] (inclusive), oldest first, from every source; never loads the samples.</summary>
    Task<IReadOnlyList<HeartRateDaySummary>> Summaries(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default);
}
