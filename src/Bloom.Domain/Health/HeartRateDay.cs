using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public readonly record struct HeartRateDayId(Guid Value) : IEntityId;

/// <summary>
/// Every heart-rate sample one source reported for one UTC day (about 5 seconds apart), kept so Insights can show the
/// day's curve and its average, lowest and highest. One record per (user, source, day): a re-import replaces it, so
/// importing a range twice never duplicates. The average, lowest and highest are stored beside the samples so a range
/// of days can be summarised without reading any samples.
/// </summary>
public class HeartRateDay : AggregateRoot<HeartRateDayId>, IHealthRecord
{
    public UserId UserId { get; private set; }
    /// <summary>The UTC date the samples fall on.</summary>
    public DateOnly Date { get; private set; }
    public HealthDataSource Source { get; private set; }
    public HeartRateSamples Samples { get; private set; } = null!;
    public int SampleCount { get; private set; }
    public decimal AvgBpm { get; private set; }
    public int MinBpm { get; private set; }
    public int MaxBpm { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private HeartRateDay() { }

    private HeartRateDay(HeartRateDayId id, UserId userId, DateOnly date, HealthDataSource source) : base(id)
    {
        UserId = userId;
        Date = date;
        Source = source;
        CreatedAt = UpdatedAt = DateTime.UtcNow;
    }

    public static HeartRateDay Create(UserId userId, DateOnly date, HealthDataSource source, HeartRateSamples samples)
    {
        var day = new HeartRateDay(EntityId.New<HeartRateDayId>(), userId, date, source);
        day.Apply(samples);
        day.ValidateState();
        return day;
    }

    /// <summary>The same day read again (late uploads add samples): replaces everything.</summary>
    public void Replace(HeartRateSamples samples)
    {
        Apply(samples);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    private void Apply(HeartRateSamples samples)
    {
        Samples = samples;
        SampleCount = samples.Count;
        AvgBpm = Math.Round((decimal)samples.Bpm.Average(), 1);
        MinBpm = samples.Bpm.Min();
        MaxBpm = samples.Bpm.Max();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (Samples is null || SampleCount == 0) throw new ArgumentException("A heart-rate day has samples.");
    }
}
