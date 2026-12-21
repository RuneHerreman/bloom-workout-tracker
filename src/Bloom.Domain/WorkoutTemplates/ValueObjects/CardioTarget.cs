using Bloom.Domain.Shared;

namespace Bloom.Domain.WorkoutTemplates.ValueObjects;

public enum CardioTargetKind { Pace, HeartRateZone }

/// <summary>What a planned cardio set aims for: a pace (seconds per km, per 100 m for a swim) or one of the user's heart-rate zones.</summary>
public record CardioTarget : ValueObject
{
    public const int MinPace = 30;
    public const int MaxPace = 3600;
    public const int MaxZone = 5;

    public CardioTargetKind Kind { get; init; }
    public int Value { get; init; }

    private CardioTarget() { }

    public static CardioTarget Create(CardioTargetKind kind, int value)
    {
        var target = new CardioTarget { Kind = kind, Value = value };
        target.Validate();
        return target;
    }

    private void Validate()
    {
        switch (Kind)
        {
            case CardioTargetKind.Pace when Value is < MinPace or > MaxPace:
                throw new ArgumentException($"A pace is {MinPace} to {MaxPace} seconds.");
            case CardioTargetKind.HeartRateZone when Value is < 1 or > MaxZone:
                throw new ArgumentException($"A heart-rate zone is 1 to {MaxZone}.");
            case not (CardioTargetKind.Pace or CardioTargetKind.HeartRateZone):
                throw new ArgumentException("Unknown target.");
        }
    }
}
