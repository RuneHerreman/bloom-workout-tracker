namespace Bloom.Infrastructure.GenericFoods;

/// <summary>A portion a dataset lists for a food ("1 medium" = 118 g).</summary>
public sealed record GenericFoodPortion(string Name, decimal Grams);

/// <summary>
/// One row of the generic foods table: a whole food from a curated, lab-derived dataset (USDA FoodData Central),
/// with its values per 100 g. Reference data shared by every user, filled by <see cref="GenericFoodImporter"/> and
/// read by <see cref="GenericFoodDatabase"/>; not part of the domain.
/// </summary>
public sealed class GenericFood
{
    public const int MaxIdLength = 32;
    public const int MaxNameLength = 200;
    public const int MaxDatasetLength = 16;
    public const int MaxSynonymsLength = 500;

    /// <summary>The dataset's code with a prefix, e.g. "usda:173944". Users' copies keep it as their ExternalId.</summary>
    public required string Id { get; init; }

    /// <summary>"USDA", "FNDDS", "BLS" (German), "Ciqual" (French) or "NEVO" (Dutch).</summary>
    public required string Dataset { get; init; }

    public required string Name { get; init; }

    /// <summary>The name in the dataset's own language when it isn't English (BLS: German, Ciqual: French, NEVO: Dutch), so a search in that language finds the food.</summary>
    public string? LocalName { get; init; }

    /// <summary>What else it's called in that language, with "|" between them (NEVO): the name as the dataset writes it and its synonyms.</summary>
    public string? Synonyms { get; init; }
    public decimal? Kcal { get; init; }
    public decimal? ProteinG { get; init; }
    public decimal? CarbsG { get; init; }
    public decimal? FatG { get; init; }
    public decimal? FibreG { get; init; }
    /// <summary>Every other nutrient the dataset gives, by catalog key, per 100 g in the catalog's unit.</summary>
    public IReadOnlyDictionary<string, decimal> Other { get; init; } = new Dictionary<string, decimal>();
    public List<GenericFoodPortion> Portions { get; init; } = [];
}
