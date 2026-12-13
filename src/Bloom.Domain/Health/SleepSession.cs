using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public readonly record struct SleepSessionId(Guid Value) : IEntityId;

/// <summary>
/// One sleep, from falling asleep to waking, as reported by one source. <see cref="Date"/> is the local calendar
/// date of waking up (so a night from 23:30 to 07:10 belongs to the morning's date) and is stored so it can be queried.
/// </summary>
public class SleepSession : AggregateRoot<SleepSessionId>, IHealthRecord
{
    public const int MaxDurationMinutes = 24 * 60;
    public const int MaxStageMinutes = 24 * 60;
    public const int MaxUtcOffsetMinutes = 14 * 60;
    public const int MinUtcOffsetMinutes = -12 * 60;

    public UserId UserId { get; private set; }
    public HealthDataSource Source { get; private set; }
    public string ExternalId { get; private set; } = null!;
    public DateTime StartUtc { get; private set; }
    public DateTime EndUtc { get; private set; }
    /// <summary>The user's local UTC offset when waking up, in minutes (e.g. +60 for CET).</summary>
    public int UtcOffsetMinutes { get; private set; }
    /// <summary>Local date of waking up.</summary>
    public DateOnly Date { get; private set; }
    public int? AwakeMin { get; private set; }
    public int? LightMin { get; private set; }
    public int? DeepMin { get; private set; }
    public int? RemMin { get; private set; }
    public int AsleepMin { get; private set; }
    public decimal? EfficiencyPct { get; private set; }
    public int? Score { get; private set; }
    /// <summary>The night over time, when the source reports its stages; null for older imports and sources without them.</summary>
    public SleepStages? Stages { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private SleepSession() { }

    private SleepSession(SleepSessionId id, UserId userId, HealthDataSource source, string externalId) : base(id)
    {
        UserId = userId;
        Source = source;
        ExternalId = HealthValidation.NormalizeExternalId(externalId);
        CreatedAt = UpdatedAt = DateTime.UtcNow;
    }

    public static SleepSession Create(UserId userId, HealthDataSource source, string externalId,
        DateTime startUtc, DateTime endUtc, int utcOffsetMinutes, int asleepMin,
        int? awakeMin = null, int? lightMin = null, int? deepMin = null, int? remMin = null,
        decimal? efficiencyPct = null, int? score = null, SleepStages? stages = null)
    {
        var s = new SleepSession(EntityId.New<SleepSessionId>(), userId, source, externalId);
        s.Apply(startUtc, endUtc, utcOffsetMinutes, asleepMin, awakeMin, lightMin, deepMin, remMin, efficiencyPct, score, stages);
        s.ValidateState();
        return s;
    }

    /// <summary>A fresh reading of the same sleep from the same source: replaces everything, and recomputes <see cref="Date"/>.</summary>
    public void Update(DateTime startUtc, DateTime endUtc, int utcOffsetMinutes, int asleepMin,
        int? awakeMin = null, int? lightMin = null, int? deepMin = null, int? remMin = null,
        decimal? efficiencyPct = null, int? score = null, SleepStages? stages = null)
    {
        Apply(startUtc, endUtc, utcOffsetMinutes, asleepMin, awakeMin, lightMin, deepMin, remMin, efficiencyPct, score, stages);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>The local date of waking up for the given end time and offset.</summary>
    public static DateOnly WakeDate(DateTime endUtc, int utcOffsetMinutes) =>
        DateOnly.FromDateTime(endUtc.AddMinutes(utcOffsetMinutes));

    private void Apply(DateTime startUtc, DateTime endUtc, int utcOffsetMinutes, int asleepMin,
        int? awakeMin, int? lightMin, int? deepMin, int? remMin, decimal? efficiencyPct, int? score, SleepStages? stages)
    {
        StartUtc = startUtc;
        EndUtc = endUtc;
        UtcOffsetMinutes = utcOffsetMinutes;
        AsleepMin = asleepMin;
        AwakeMin = awakeMin;
        LightMin = lightMin;
        DeepMin = deepMin;
        RemMin = remMin;
        EfficiencyPct = HealthValidation.Round(efficiencyPct, 1);
        Score = score;
        Stages = stages;
        if (endUtc.Kind == DateTimeKind.Utc && utcOffsetMinutes is >= MinUtcOffsetMinutes and <= MaxUtcOffsetMinutes)
            Date = WakeDate(endUtc, utcOffsetMinutes);
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (StartUtc.Kind != DateTimeKind.Utc || EndUtc.Kind != DateTimeKind.Utc)
            throw new ArgumentException("Sleep start and end must be UTC.");
        if (EndUtc <= StartUtc)
            throw new ArgumentException("Sleep must end after it starts.", nameof(EndUtc));
        if (EndUtc - StartUtc > TimeSpan.FromMinutes(MaxDurationMinutes))
            throw new ArgumentException("A sleep session cannot be longer than 24 hours.", nameof(EndUtc));
        HealthValidation.InRange(UtcOffsetMinutes, MinUtcOffsetMinutes, MaxUtcOffsetMinutes, nameof(UtcOffsetMinutes));
        HealthValidation.InRange(AsleepMin, 0, MaxStageMinutes, nameof(AsleepMin));
        HealthValidation.InRange(AwakeMin, 0, MaxStageMinutes, nameof(AwakeMin));
        HealthValidation.InRange(LightMin, 0, MaxStageMinutes, nameof(LightMin));
        HealthValidation.InRange(DeepMin, 0, MaxStageMinutes, nameof(DeepMin));
        HealthValidation.InRange(RemMin, 0, MaxStageMinutes, nameof(RemMin));
        HealthValidation.InRange(EfficiencyPct, 0m, 100m, nameof(EfficiencyPct));
        HealthValidation.InRange(Score, 0, 100, nameof(Score));
        if (AsleepMin > (EndUtc - StartUtc).TotalMinutes)
            throw new ArgumentException("Time asleep cannot exceed the length of the session.", nameof(AsleepMin));
        if (Stages is { } stages && stages.EndS.Max() > (EndUtc - StartUtc).TotalSeconds + 60)
            throw new ArgumentException("The stages lie inside the sleep.", nameof(Stages));
    }
}
