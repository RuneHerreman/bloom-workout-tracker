using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// More calories on training days, less on rest days, the same over the week (#130): how much more, and over how many
/// training days a week the rest days pay it back.
/// </summary>
public record TrainingSplit : ValueObject
{
    public const int MaxShiftPct = 20;
    /// <summary>A rest day keeps at least this share of the average, however many days someone trains.</summary>
    public const decimal MinRestShare = 0.75m;

    public int ShiftPct { get; init; }
    public decimal DaysPerWeek { get; init; }

    private TrainingSplit() { }

    public static TrainingSplit Create(int shiftPct, decimal daysPerWeek)
    {
        if (shiftPct is <= 0 or > MaxShiftPct) throw new ArgumentException($"The training-day shift is 1 to {MaxShiftPct} %.");
        if (daysPerWeek is <= 0 or >= 7) throw new ArgumentException("A split needs training days and rest days in the week.");
        return new TrainingSplit { ShiftPct = shiftPct, DaysPerWeek = daysPerWeek };
    }

    /// <summary>The calories on a training or rest day that average <paramref name="averageKcal"/> over the week.</summary>
    public int Kcal(int averageKcal, bool trainingDay)
    {
        var rest = 7 - DaysPerWeek;
        // Many training days leave few rest days to pay for them: then the shift shrinks instead of the rest days vanishing.
        var shift = Math.Min(ShiftPct / 100m, (1 - MinRestShare) * rest / DaysPerWeek);
        var kcal = trainingDay ? averageKcal * (1 + shift) : averageKcal * (1 - shift * DaysPerWeek / rest);
        return (int)Math.Round(kcal, MidpointRounding.AwayFromZero);
    }
}
