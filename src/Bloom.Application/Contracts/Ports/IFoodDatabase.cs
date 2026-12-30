using Bloom.Domain.Nutrition;

namespace Bloom.Application.Contracts.Ports;

/// <summary>Nutrients per 100 g as a food database has them. Any value can be missing.</summary>
/// <param name="Other">Every other nutrient the database gives, by <see cref="NutrientCatalog"/> key, in the catalog's unit;
/// each adapter maps its own names and units.</param>
public sealed record FoodCandidateNutrients(
    decimal? Kcal, decimal? ProteinG, decimal? CarbsG, decimal? FatG, decimal? FibreG,
    IReadOnlyDictionary<string, decimal>? Other = null)
{
    // By value, with no map the same as an empty one: two reads of one product are the same nutrients.
    public bool Equals(FoodCandidateNutrients? other) =>
        other is not null && Kcal == other.Kcal && ProteinG == other.ProteinG && CarbsG == other.CarbsG && FatG == other.FatG
        && FibreG == other.FibreG && (Other?.Count ?? 0) == (other.Other?.Count ?? 0)
        && (Other ?? new Dictionary<string, decimal>()).All(p => other.Other!.TryGetValue(p.Key, out var v) && v == p.Value);

    public override int GetHashCode() => HashCode.Combine(Kcal, ProteinG, CarbsG, FatG, FibreG, Other?.Count ?? 0);
}

/// <summary>A common portion the database knows for a food ("1 medium" = 118 g).</summary>
public sealed record FoodCandidatePortion(string Name, decimal Grams);

/// <summary>A food found in an outside food database, before it is copied into the user's foods.</summary>
/// <param name="ExternalId">The database's id: a barcode for Open Food Facts, the dataset's code for generic foods ("usda:173944").</param>
/// <param name="ServingGrams">One serving as the database states it (Open Food Facts' serving size).</param>
/// <param name="Source">Where the user's copy will say it came from.</param>
/// <param name="Dataset">For generic foods, the curated dataset it comes from ("USDA").</param>
/// <param name="Portions">Common portions with their weights, besides <paramref name="ServingGrams"/>.</param>
public sealed record FoodCandidate(
    string ExternalId,
    string Name,
    string? Brand,
    FoodCandidateNutrients Per100G,
    decimal? ServingGrams,
    FoodSource Source = FoodSource.OpenFoodFacts,
    string? Dataset = null,
    IReadOnlyList<FoodCandidatePortion>? Portions = null);

/// <summary>What a search found.</summary>
/// <param name="Incomplete">Part of the databases behind the search couldn't be reached; <paramref name="Found"/> holds what the rest had.</param>
/// <param name="Guessed">Nothing matched what was typed; <paramref name="Found"/> is what was probably meant.</param>
public sealed record FoodSearchResult(IReadOnlyList<FoodCandidate> Found, bool Incomplete = false, bool Guessed = false);

/// <summary>
/// Public food databases: Open Food Facts (branded products, live) and generic foods (USDA FoodData Central, a local
/// table). Both calls throw <see cref="Bloom.Shared.Exceptions.FoodDatabaseUnavailableException"/> when nothing behind
/// them can be reached in time.
/// </summary>
public interface IFoodDatabase
{
    /// <summary>
    /// Foods matching the text, best first. <paramref name="countries"/> (Open Food Facts tags like "en:france") puts the
    /// products sold there first, their neighbours next; null or none keeps the server's default region. <paramref name="language"/>
    /// is the language the person uses Bloom in ("nl", "fr", "de", "en"; null = unknown): it settles words that mean one
    /// food in one language and another in the next ("paprika").
    /// </summary>
    Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default);

    /// <summary>The product with this barcode, or null when the database doesn't know it.</summary>
    Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default);
}
