using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// Another app's expenditure estimate for one day (a MacroFactor export), kept next to Bloom's own so the two can be
/// compared. Bloom's estimate only uses it as its starting point.
/// </summary>
public record ImportedExpenditure : ValueObject
{
    public DateOnly Date { get; init; }
    public int Kcal { get; init; }

    private ImportedExpenditure() { }

    public static ImportedExpenditure Create(DateOnly date, int kcal)
    {
        if (kcal is < ExpenditureEstimate.MinKcal or > ExpenditureEstimate.MaxKcal)
            throw new ArgumentException($"An expenditure estimate is between {ExpenditureEstimate.MinKcal} and {ExpenditureEstimate.MaxKcal} kcal.", nameof(kcal));
        return new ImportedExpenditure { Date = date, Kcal = kcal };
    }
}
