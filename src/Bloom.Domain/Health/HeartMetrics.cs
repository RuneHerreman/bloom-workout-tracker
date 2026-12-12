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
    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public HealthDataSource Source { get; private set; }
    public string ExternalId { get; private set; } = null!;
    public int? RestingHr { get; private set; }
    public decimal? HrvRmssdMs { get; private set; }
    public decimal? SpO2Pct { get; private set; }
    public decimal? RespiratoryRate { get; private set; }
    public decimal? SkinTempDeltaC { get; private set; }
    /// <summary>Estimated VO2 max (ml/kg/min), the watch's cardio fitness score.</summary>
    public decimal? Vo2Max { get; private set; }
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
        int? restingHr = null, decimal? hrvRmssdMs = null, decimal? spO2Pct = null, decimal? respiratoryRate = null, decimal? skinTempDeltaC = null, decimal? vo2Max = null)
    {
        var h = new HeartMetrics(EntityId.New<HeartMetricsId>(), userId, date, source, externalId);
        h.Apply(restingHr, hrvRmssdMs, spO2Pct, respiratoryRate, skinTempDeltaC, vo2Max);
        h.ValidateState();
        return h;
    }

    /// <summary>A fresh reading for the same day from the same source: replaces every metric (a null clears it).</summary>
    public void Update(int? restingHr, decimal? hrvRmssdMs, decimal? spO2Pct, decimal? respiratoryRate, decimal? skinTempDeltaC, decimal? vo2Max = null)
    {
        Apply(restingHr, hrvRmssdMs, spO2Pct, respiratoryRate, skinTempDeltaC, vo2Max);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    private void Apply(int? restingHr, decimal? hrvRmssdMs, decimal? spO2Pct, decimal? respiratoryRate, decimal? skinTempDeltaC, decimal? vo2Max)
    {
        Vo2Max = HealthValidation.Round(vo2Max, 1);
        RestingHr = restingHr;
        HrvRmssdMs = HealthValidation.Round(hrvRmssdMs, 1);
        SpO2Pct = HealthValidation.Round(spO2Pct, 1);
        RespiratoryRate = HealthValidation.Round(respiratoryRate, 1);
        SkinTempDeltaC = HealthValidation.Round(skinTempDeltaC, 2);
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        // Only what can't be true by definition is rejected; there are no "plausible range" limits.
        // Skin temperature is a deviation from your baseline, so any sign is valid.
        HealthValidation.Positive(RestingHr, nameof(RestingHr));
        HealthValidation.Positive(HrvRmssdMs, nameof(HrvRmssdMs));
        HealthValidation.InRange(SpO2Pct, 0m, 100m, nameof(SpO2Pct));
        HealthValidation.Positive(RespiratoryRate, nameof(RespiratoryRate));
        HealthValidation.Positive(Vo2Max, nameof(Vo2Max));
        if (RestingHr is null && HrvRmssdMs is null && SpO2Pct is null && RespiratoryRate is null && SkinTempDeltaC is null && Vo2Max is null)
            throw new ArgumentException("At least one heart metric is required.");
    }
}
