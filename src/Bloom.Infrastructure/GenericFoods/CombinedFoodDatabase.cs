using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Food search over generic foods and Open Food Facts together. A plain query ("banana") lists the generic matches
/// first, then the branded products (generic typo guesses go last); a query that names a brand of the products found ("yoplait skyr") lists the
/// products first. Barcodes only exist in Open Food Facts. With Open Food Facts down the generic matches still come
/// back, marked incomplete; only when both find nothing and Open Food Facts is down does the search fail as before.
/// </summary>
public sealed class CombinedFoodDatabase(IFoodDatabase generic, IFoodDatabase products, ILogger<CombinedFoodDatabase> logger) : IFoodDatabase
{
    public async Task<FoodSearchResult> Search(string query, int limit, string? country = null, string? language = null, CancellationToken ct = default)
    {
        // At most half the list is generic, so branded products always get room too.
        var genericLimit = Math.Max(1, limit / 2);
        var genericTask = generic.Search(query, genericLimit, language: language, ct: ct);
        var productsTask = SearchProducts(query, limit, country, language, ct);
        var (genericFound, _, guessed) = await genericTask;
        var (productsFound, productsDown) = await productsTask;

        if (productsDown && genericFound.Count == 0)
            throw new FoodDatabaseUnavailableException("Open Food Facts couldn't be reached and no generic food matched.");

        // A guess at a typo never goes above what the products have; it keeps its place under a full list of them.
        if (guessed)
            return new FoodSearchResult(productsFound.Take(limit - genericFound.Count).Concat(genericFound).ToList(), Incomplete: productsDown);

        var (first, then) = NamesABrand(query, productsFound) ? (productsFound, genericFound) : (genericFound, productsFound);
        return new FoodSearchResult(first.Concat(then).Take(limit).ToList(), Incomplete: productsDown);
    }

    public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) => products.ByBarcode(barcode, ct);

    private async Task<(IReadOnlyList<FoodCandidate> Found, bool Down)> SearchProducts(string query, int limit, string? country, string? language, CancellationToken ct)
    {
        try
        {
            var result = await products.Search(query, limit, country, language, ct);
            return (result.Found, result.Incomplete);
        }
        catch (FoodDatabaseUnavailableException e)
        {
            logger.LogWarning("Open Food Facts unavailable, generic foods only | Reason: {Reason}", e.Message);
            return ([], true);
        }
    }

    /// <summary>Whether a whole brand of one of the products ("Yoplait", "Ben & Jerry's") is in the query.</summary>
    public static bool NamesABrand(string query, IEnumerable<FoodCandidate> found)
    {
        var text = $" {string.Join(' ', GenericFoodDatabase.Words(query))} ";
        return found
            .Where(p => p.Brand is not null)
            .SelectMany(p => p.Brand!.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            .Select(b => string.Join(' ', GenericFoodDatabase.Words(b)))
            .Where(b => b.Length >= 2)
            .Any(b => text.Contains($" {b} ", StringComparison.Ordinal));
    }
}
