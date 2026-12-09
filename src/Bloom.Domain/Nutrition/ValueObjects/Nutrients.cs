using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// What a food holds per 100 g, or the total of one logged entry or a day. Energy and the macros are always known;
/// fibre and everything in <see cref="Other"/> (keyed by <see cref="NutrientCatalog"/>) only when a label or database
/// gives them. Missing means unknown, never zero. Kcal is not checked against 4/4/9: labels rarely add up exactly.
/// </summary>
public record Nutrients : ValueObject
{
    public const decimal Max = 100_000m;
    /// <summary>The cap for the other nutrients: µg add up (a kilo of liver is 90 000 µg of vitamin A).</summary>
    public const decimal MaxOther = 10_000_000m;

    private static readonly IReadOnlyDictionary<string, decimal> None = new Dictionary<string, decimal>();

    public decimal Kcal { get; init; }
    public decimal ProteinG { get; init; }
    public decimal CarbsG { get; init; }
    public decimal FatG { get; init; }
    public decimal? FibreG { get; init; }
    /// <summary>
    /// Every other known nutrient, in the unit of its catalog entry (g, mg or µg). Entries stored before the catalog
    /// have no map: read as empty.
    /// </summary>
    public IReadOnlyDictionary<string, decimal> Other { get => _other ?? None; init => _other = value; }
    private readonly IReadOnlyDictionary<string, decimal>? _other;

    public static readonly Nutrients Zero = new(0, 0, 0, 0, null, None);

    private Nutrients() { }

    private Nutrients(decimal kcal, decimal proteinG, decimal carbsG, decimal fatG, decimal? fibreG, IReadOnlyDictionary<string, decimal> other)
    {
        Kcal = Round(kcal);
        ProteinG = Round(proteinG);
        CarbsG = Round(carbsG);
        FatG = Round(fatG);
        FibreG = fibreG is { } f ? Round(f) : null;
        // Two decimals: B1, copper and manganese come in hundredths of a milligram per 100 g.
        Other = other.Count == 0 ? None : other.ToDictionary(p => p.Key, p => Math.Round(p.Value, 2, MidpointRounding.AwayFromZero), StringComparer.Ordinal);
    }

    public static Nutrients Create(
        decimal kcal, decimal proteinG, decimal carbsG, decimal fatG, decimal? fibreG = null,
        IReadOnlyDictionary<string, decimal>? other = null)
    {
        var n = new Nutrients(kcal, proteinG, carbsG, fatG, fibreG, other ?? None);
        n.Validate();
        return n;
    }

    /// <summary>A nutrient by its catalog key; null when it isn't known.</summary>
    public decimal? this[string key] => key switch
    {
        NutrientCatalog.Energy => Kcal,
        NutrientCatalog.Protein => ProteinG,
        NutrientCatalog.Carbs => CarbsG,
        NutrientCatalog.Fat => FatG,
        NutrientCatalog.Fibre => FibreG,
        _ => Other.TryGetValue(key, out var v) ? v : null,
    };

    /// <summary>These values times <paramref name="factor"/>, e.g. per-100 g values × 1.5 for 150 g.</summary>
    public Nutrients Scale(decimal factor)
    {
        Asserts.EnsureNotNegative(factor);
        return Create(Kcal * factor, ProteinG * factor, CarbsG * factor, FatG * factor, FibreG * factor,
            Other.ToDictionary(p => p.Key, p => p.Value * factor));
    }

    /// <summary>
    /// The sum of two, e.g. for a day's totals. A nutrient is known when either side knows it: the total is what's known,
    /// so a day where one food lacks vitamin C still shows the others' (how much is covered is worked out apart).
    /// </summary>
    public Nutrients Plus(Nutrients other)
    {
        var sum = new Dictionary<string, decimal>(Other, StringComparer.Ordinal);
        foreach (var (key, value) in other.Other) sum[key] = sum.GetValueOrDefault(key) + value;
        return Create(Kcal + other.Kcal, ProteinG + other.ProteinG, CarbsG + other.CarbsG, FatG + other.FatG,
            FibreG is null && other.FibreG is null ? null : (FibreG ?? 0) + (other.FibreG ?? 0), sum);
    }

    /// <summary>Plausible as a label per 100 g: at most 900 kcal and 100 g of macros (a little over for label rounding).</summary>
    public bool IsPlausiblePer100G() =>
        Kcal <= 900 && ProteinG + CarbsG + FatG <= 105 && (FibreG ?? 0) <= 100;

    // A record compares its dictionary by reference; two profiles with the same values are the same value.
    public virtual bool Equals(Nutrients? other) =>
        other is not null && Kcal == other.Kcal && ProteinG == other.ProteinG && CarbsG == other.CarbsG && FatG == other.FatG
        && FibreG == other.FibreG && Other.Count == other.Other.Count
        && Other.All(p => other.Other.TryGetValue(p.Key, out var v) && v == p.Value);

    public override int GetHashCode() =>
        HashCode.Combine(Kcal, ProteinG, CarbsG, FatG, FibreG, Other.Count);

    private static decimal Round(decimal v) => Math.Round(v, 1, MidpointRounding.AwayFromZero);

    private void Validate()
    {
        foreach (var v in new[] { Kcal, ProteinG, CarbsG, FatG, FibreG ?? 0 })
        {
            Asserts.EnsureNotNegative(v);
            Asserts.EnsureLessThan(v, Max);
        }
        foreach (var (key, v) in Other)
        {
            if (!NutrientCatalog.IsOther(key)) throw new ArgumentException($"'{key}' isn't a nutrient Bloom knows (or it's a field, not part of Other).");
            Asserts.EnsureNotNegative(v);
            Asserts.EnsureLessThan(v, MaxOther);
        }
    }
}
