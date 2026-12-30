namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// Generic whole foods for a meal described in words (#218). Unlike <see cref="IFoodDatabase"/> it never offers a product,
/// never guesses, and puts the food as it's eaten first. Throws
/// <see cref="Bloom.Shared.Exceptions.FoodDatabaseUnavailableException"/> when it can't be read.
/// </summary>
public interface IGenericFoods
{
    /// <summary>
    /// Generic foods for a search, best first, without calling out: what <see cref="IFoodDatabase.Search"/> lists before the
    /// products. <see cref="FoodSearchResult.Guessed"/> when nothing matched as typed.
    /// </summary>
    Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default);

    /// <summary>Generic foods that have every word of the name, the most likely one meant first.</summary>
    Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default);
}
