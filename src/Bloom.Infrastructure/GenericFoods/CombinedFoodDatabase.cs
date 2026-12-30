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
    public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default)
    {
        // At most half the list is generic, so branded products always get room too.
        var genericLimit = Math.Max(1, limit / 2);
        var genericTask = generic.Search(query, genericLimit, language: language, ct: ct);
        var productsTask = SearchProducts(query, limit, countries, language, ct);
        var (genericFound, _, guessed) = await genericTask;
        var (productsFound, productsDown) = await productsTask;

        if (productsDown && genericFound.Count == 0)
            throw new FoodDatabaseUnavailableException("Open Food Facts couldn't be reached and no generic food matched.");

        // A guess at a typo never goes above what the products have; it keeps its place under a full list of them.
        if (guessed)
            return new FoodSearchResult(productsFound.Take(limit - genericFound.Count).Concat(genericFound).ToList(), Incomplete: productsDown);

        var (first, then) = NamesABrand(query, productsFound, genericFound, language) ? (productsFound, genericFound) : (genericFound, productsFound);
        return new FoodSearchResult(first.Concat(then).Take(limit).ToList(), Incomplete: productsDown);
    }

    public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) => products.ByBarcode(barcode, ct);

    private async Task<(IReadOnlyList<FoodCandidate> Found, bool Down)> SearchProducts(string query, int limit, IReadOnlyList<string>? countries, string? language, CancellationToken ct)
    {
        try
        {
            var result = await products.Search(query, limit, countries, language, ct);
            return (result.Found, result.Incomplete);
        }
        catch (FoodDatabaseUnavailableException e)
        {
            logger.LogWarning("Open Food Facts unavailable, generic foods only | Reason: {Reason}", e.Message);
            return ([], true);
        }
    }

    /// <summary>
    /// Whether a whole brand of one of the products ("Yoplait", "Ben & Jerry's") is in the query. A "brand" that is just the
    /// name of a food doesn't count: products with the brand "Milk" or "Chicken" exist, and nobody typing that means them;
    /// so do "Appel" and "Yoghurt", hence the food's English name too.
    /// </summary>
    public static bool NamesABrand(string query, IEnumerable<FoodCandidate> found, IEnumerable<FoodCandidate>? foods = null, string? language = null)
    {
        var foodNames = (foods ?? [])
            .SelectMany(f => new[] { f.Name, EuropeanFoodWords.ToUsda(f.Name, language) })   // shown as "Rijst, gekookt" in Dutch
            .Select(name => GenericFoodDatabase.Words(name).Select(GenericFoodDatabase.Singular).ToHashSet()).ToList();
        bool Named(string words) => foodNames.Any(name => GenericFoodDatabase.Words(words).All(w => name.Contains(GenericFoodDatabase.Singular(w))));
        bool IsAFood(string brand) => Named(brand) || Named(EuropeanFoodWords.ToUsda(brand, language));
        var text = $" {string.Join(' ', GenericFoodDatabase.Words(query))} ";
        return found
            .Where(p => p.Brand is not null)
            .SelectMany(p => p.Brand!.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            .Select(b => string.Join(' ', GenericFoodDatabase.Words(b)))
            .Where(b => b.Length >= 2)
            .Any(b => text.Contains($" {b} ", StringComparison.Ordinal) && !IsAFood(b));
    }
}
