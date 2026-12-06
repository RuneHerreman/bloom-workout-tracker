using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Query">A name or brand, or a barcode (6 to 14 digits).</param>
public sealed record SearchFoodsInput(string Query);

/// <param name="Foods">The user's own foods first: those matching the text, and their copies of products found online.</param>
/// <param name="Products">Products from the food database the user hasn't saved yet.</param>
/// <param name="OnlineUnavailable">The food database couldn't be reached; <paramref name="Foods"/> is still complete.</param>
public sealed record SearchFoodsOutput(IReadOnlyList<FoodData> Foods, IReadOnlyList<ProductData> Products, bool OnlineUnavailable);

/// <summary>
/// Searches the user's foods and the public food database together. A barcode looks the product up directly.
/// A product the user already saved comes back as their food, so picking it again reuses that copy.
/// </summary>
public class SearchFoods(IUnitOfWork uow, ICurrentUser currentUser, IFoodDatabase database, ILogger<SearchFoods> logger)
    : IUseCase<SearchFoodsInput, SearchFoodsOutput>
{
    public const int MinQueryLength = 2;
    public const int MaxOwnResults = 50;
    public const int MaxProducts = 20;

    public async Task<SearchFoodsOutput> Execute(SearchFoodsInput input, CancellationToken ct = default)
    {
        var query = input.Query?.Trim() ?? "";
        if (query.Length < MinQueryLength)
            throw new InvalidNutritionException($"Type at least {MinQueryLength} characters to search.");

        var repo = uow.Repo<IFoodRepository>();
        var isBarcode = NutritionInput.IsBarcode(query);
        var own = isBarcode ? [] : (await repo.ForUser(currentUser.UserId, query, MaxOwnResults, ct)).ToList();

        IReadOnlyList<FoodCandidate> found;
        var unavailable = false;
        try
        {
            found = isBarcode
                ? await database.ByBarcode(query, ct) is { } product ? [product] : []
                : await database.Search(query, MaxProducts, ct);
        }
        catch (FoodDatabaseUnavailableException e)
        {
            logger.LogWarning("Food database unavailable, own foods only | User: {UserId} - Reason: {Reason}", currentUser.UserId, e.Message);
            found = [];
            unavailable = true;
        }

        // Without the database a barcode can still be one of the user's saved products.
        var barcodes = isBarcode ? [query] : found.Select(p => p.Barcode).Distinct().ToList();
        var copies = await repo.WithExternalIds(currentUser.UserId, FoodSource.OpenFoodFacts, barcodes, ct);
        var copied = copies.Select(f => f.ExternalId!).ToHashSet();
        foreach (var copy in copies.Where(c => own.All(o => o.Id != c.Id)))
            own.Add(copy);

        var products = found
            .Where(p => !copied.Contains(p.Barcode))
            .DistinctBy(p => p.Barcode)
            .Select(p => p.ToData())
            .ToList();

        return new SearchFoodsOutput(own.Select(f => f.ToData()).ToList(), products, unavailable);
    }
}
