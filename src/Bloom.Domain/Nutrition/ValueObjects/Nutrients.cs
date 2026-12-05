using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// Energy and macros: per 100 g on a food, or the total of one logged entry. Fibre is optional because many labels
/// leave it out. Values are rounded to one decimal. Kcal is not checked against 4/4/9: labels rarely add up exactly.
/// </summary>
public record Nutrients : ValueObject
{
    public const decimal Max = 100_000m;

    public decimal Kcal { get; init; }
    public decimal ProteinG { get; init; }
    public decimal CarbsG { get; init; }
    public decimal FatG { get; init; }
    public decimal? FibreG { get; init; }

    public static readonly Nutrients Zero = new(0, 0, 0, 0, null);

    private Nutrients() { }

    private Nutrients(decimal kcal, decimal proteinG, decimal carbsG, decimal fatG, decimal? fibreG)
    {
        Kcal = Round(kcal);
        ProteinG = Round(proteinG);
        CarbsG = Round(carbsG);
        FatG = Round(fatG);
        FibreG = fibreG is { } f ? Round(f) : null;
    }

    public static Nutrients Create(decimal kcal, decimal proteinG, decimal carbsG, decimal fatG, decimal? fibreG = null)
    {
        var n = new Nutrients(kcal, proteinG, carbsG, fatG, fibreG);
        n.Validate();
        return n;
    }

    /// <summary>These values times <paramref name="factor"/>, e.g. per-100 g values × 1.5 for 150 g.</summary>
    public Nutrients Scale(decimal factor)
    {
        Asserts.EnsureNotNegative(factor);
        return Create(Kcal * factor, ProteinG * factor, CarbsG * factor, FatG * factor, FibreG * factor);
    }

    /// <summary>The sum of two, e.g. for a day's totals. Fibre is known when either side knows it.</summary>
    public Nutrients Plus(Nutrients other) =>
        Create(Kcal + other.Kcal, ProteinG + other.ProteinG, CarbsG + other.CarbsG, FatG + other.FatG,
            FibreG is null && other.FibreG is null ? null : (FibreG ?? 0) + (other.FibreG ?? 0));

    /// <summary>Plausible as a label per 100 g: at most 900 kcal and 100 g of macros (a little over for label rounding).</summary>
    public bool IsPlausiblePer100G() =>
        Kcal <= 900 && ProteinG + CarbsG + FatG <= 105 && (FibreG ?? 0) <= 100;

    private static decimal Round(decimal v) => Math.Round(v, 1, MidpointRounding.AwayFromZero);

    private void Validate()
    {
        foreach (var v in new[] { Kcal, ProteinG, CarbsG, FatG, FibreG ?? 0 })
        {
            Asserts.EnsureNotNegative(v);
            Asserts.EnsureLessThan(v, Max);
        }
    }
}
