namespace Bloom.Application.Contracts.Ports;

/// <summary>Nutrients per 100 g as a food database has them. Any value can be missing.</summary>
public sealed record FoodCandidateNutrients(decimal? Kcal, decimal? ProteinG, decimal? CarbsG, decimal? FatG, decimal? FibreG);

/// <summary>A product found in an outside food database, before it is copied into the user's foods.</summary>
public sealed record FoodCandidate(
    string Barcode,
    string Name,
    string? Brand,
    FoodCandidateNutrients Per100G,
    decimal? ServingGrams);

/// <summary>
/// A public food database (Open Food Facts today; USDA or NEVO could be other adapters). Both calls throw
/// <see cref="Bloom.Shared.Exceptions.FoodDatabaseUnavailableException"/> when the service can't be reached in time.
/// </summary>
public interface IFoodDatabase
{
    /// <summary>Products matching the text, best first.</summary>
    Task<IReadOnlyList<FoodCandidate>> Search(string query, int limit, CancellationToken ct = default);

    /// <summary>The product with this barcode, or null when the database doesn't know it.</summary>
    Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default);
}
