using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public readonly record struct HeartMetricsId(Guid Value) : IEntityId;

/// <summary>
/// One day of heart and recovery vitals (resting HR, HRV, SpO2, respiratory rate, skin temperature deviation)
/// as reported by one source.
/// </summary>
public class HeartMetrics : AggregateRoot<HeartMetricsId>, IHealthRecord
{
    public const int MinRestingHr = 25;
    public const int MaxRestingHr = 220;
    public const decimal MinHrvRmssdMs = 1m;
    public const decimal MaxHrvRmssdMs = 300m;
    public const decimal MinSpO2Pct = 50m;
    public const decimal MaxSpO2Pct = 100m;
    public const decimal MinRespiratoryRate = 4m;
    public const decimal MaxRespiratoryRate = 60m;
    public const decimal MinSkinTempDeltaC = -5m;
    public const decimal MaxSkinTempDeltaC = 5m;

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public HealthDataSource Source { get; private set; }
    public string ExternalId { get; private set; } = null!;
    public int? RestingHr { get; private set; }
    public decimal? HrvRmssdMs { get; private set; }
    public decimal? SpO2Pct { get; private set; }
    public decimal? RespiratoryRate { get; private set; }
    public decimal? SkinTempDeltaC { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private HeartMetrics() { }

    private HeartMetrics(HeartMetricsId id, UserId userId, DateOnly date, HealthDataSource source, string externalId) : base(id)
    {
        UserId = userId;
        Date = date;
        Source = source;
        ExternalId = HealthValidation.NormalizeExternalId(externalId);
        CreatedAt = UpdatedAt = DateTime.UtcNow;
    }

    public static HeartMetrics Create(UserId userId, DateOnly date, HealthDataSource source, string externalId,
        int? restingHr = null, decimal? hrvRmssdMs = null, decimal? spO2Pct = null, decimal? respiratoryRate = null, decimal? skinTempDeltaC = null)
    {
        var h = new HeartMetrics(EntityId.New<HeartMetricsId>(), userId, date, source, externalId);
        h.Apply(restingHr, hrvRmssdMs, spO2Pct, respiratoryRate, skinTempDeltaC);
        h.ValidateState();
        return h;
    }

    /// <summary>A fresh reading for the same day from the same source: replaces every metric (a null clears it).</summary>
    public void Update(int? restingHr, decimal? hrvRmssdMs, decimal? spO2Pct, decimal? respiratoryRate, decimal? skinTempDeltaC)
    {
        Apply(restingHr, hrvRmssdMs, spO2Pct, respiratoryRate, skinTempDeltaC);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    private void Apply(int? restingHr, decimal? hrvRmssdMs, decimal? spO2Pct, decimal? respiratoryRate, decimal? skinTempDeltaC)
    {
        RestingHr = restingHr;
        HrvRmssdMs = HealthValidation.Round(hrvRmssdMs, 1);
        SpO2Pct = HealthValidation.Round(spO2Pct, 1);
        RespiratoryRate = HealthValidation.Round(respiratoryRate, 1);
        SkinTempDeltaC = HealthValidation.Round(skinTempDeltaC, 2);
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        HealthValidation.InRange(RestingHr, MinRestingHr, MaxRestingHr, nameof(RestingHr));
        HealthValidation.InRange(HrvRmssdMs, MinHrvRmssdMs, MaxHrvRmssdMs, nameof(HrvRmssdMs));
        HealthValidation.InRange(SpO2Pct, MinSpO2Pct, MaxSpO2Pct, nameof(SpO2Pct));
        HealthValidation.InRange(RespiratoryRate, MinRespiratoryRate, MaxRespiratoryRate, nameof(RespiratoryRate));
        HealthValidation.InRange(SkinTempDeltaC, MinSkinTempDeltaC, MaxSkinTempDeltaC, nameof(SkinTempDeltaC));
        if (RestingHr is null && HrvRmssdMs is null && SpO2Pct is null && RespiratoryRate is null && SkinTempDeltaC is null)
            throw new ArgumentException("At least one heart metric is required.");
    }
}
