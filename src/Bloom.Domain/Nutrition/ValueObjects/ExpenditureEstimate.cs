using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>How much the estimate rests on your own data.</summary>
public enum EstimateQuality
{
    /// <summary>Not enough logging yet: the formula (resting energy × activity).</summary>
    Formula,
    Low,
    Medium,
    High,
    /// <summary>Not enough logging yet: another app's imported estimate, where Bloom's starts from.</summary>
    Imported,
}

/// <summary>What Bloom thinks you burned on one day, in kcal.</summary>
public record ExpenditureEstimate : ValueObject
{
    public const int MinKcal = 800;
    public const int MaxKcal = 8_000;

    public DateOnly Date { get; init; }
    public int Kcal { get; init; }
    public EstimateQuality Quality { get; init; }

    private ExpenditureEstimate() { }

    public static ExpenditureEstimate Create(DateOnly date, int kcal, EstimateQuality quality)
    {
        Asserts.EnsureTrue(Enum.IsDefined(quality));
        if (kcal is < MinKcal or > MaxKcal)
            throw new ArgumentException($"An expenditure estimate is between {MinKcal} and {MaxKcal} kcal.", nameof(kcal));
        return new ExpenditureEstimate { Date = date, Kcal = kcal, Quality = quality };
    }
}
