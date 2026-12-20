using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioSessions.ValueObjects;

/// <summary>One step of a session: what it is, how it ends and an optional target.</summary>
public record CardioStep : ValueObject
{
    private const int MaxAmount = 200_000;

    public StepKind Kind { get; init; }
    public StepEnd EndsBy { get; init; }
    /// <summary>Metres when it ends by distance, seconds when it ends by time.</summary>
    public int Amount { get; init; }
    public TargetKind Target { get; init; }
    /// <summary>Seconds per km (per 100 m for a swim) for a pace, the zone number for a heart-rate zone; null without a target.</summary>
    public int? TargetValue { get; init; }

    private CardioStep() { }

    public static CardioStep Create(StepKind kind, StepEnd endsBy, int amount, TargetKind target, int? targetValue)
    {
        var step = new CardioStep
        {
            Kind = kind,
            EndsBy = endsBy,
            Amount = amount,
            Target = target,
            TargetValue = target == TargetKind.None ? null : targetValue,
        };
        step.Validate();
        return step;
    }

    private void Validate()
    {
        if (!Enum.IsDefined(Kind) || !Enum.IsDefined(EndsBy) || !Enum.IsDefined(Target)) throw new ArgumentException("Unknown step value.");
        if (Amount is < 1 or > MaxAmount) throw new ArgumentException("A step needs a length.");
        switch (Target)
        {
            case TargetKind.Pace when TargetValue is not (>= 30 and <= 3600):
                throw new ArgumentException("A pace is 30 to 3600 seconds per km.");
            case TargetKind.HeartRateZone when TargetValue is not (>= 1 and <= 5):
                throw new ArgumentException("A heart-rate zone is 1 to 5.");
        }
    }
}
