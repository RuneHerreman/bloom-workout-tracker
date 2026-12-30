using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Query">A name or brand, or a barcode (6 to 14 digits).</param>
/// <param name="Language">The language the app is in ("nl", "fr", "de", "en"); null when unknown.</param>
/// <param name="LocalOnly">Only your own foods and the generic ones, so there's an answer at once while the products load.</param>
public sealed record SearchFoodsInput(string Query, string? Language = null, bool LocalOnly = false);

/// <param name="Foods">The user's own foods first: those matching the text, and their copies of products found online.</param>
/// <param name="Products">Generic foods and products from the food databases the user hasn't saved yet, best first.</param>
/// <param name="OnlineUnavailable">Open Food Facts couldn't be reached; <paramref name="Foods"/> and the generic foods are still complete.</param>
public sealed record SearchFoodsOutput(IReadOnlyList<FoodData> Foods, IReadOnlyList<ProductData> Products, bool OnlineUnavailable);

/// <summary>
/// Searches the user's foods and the public food databases (generic foods, Open Food Facts) together. A barcode finds
/// the user's food with it, else looks the product up directly. A food the user already saved comes back as their food, so picking it again reuses that copy.
/// </summary>
public class SearchFoods(IUnitOfWork uow, ICurrentUser currentUser, IFoodDatabase database, ILogger<SearchFoods> logger, IFoodWords? words = null,
    IGenericFoods? generic = null)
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
        // A scan finds your own food first; only a barcode none of your foods has goes to the food database.
        if (isBarcode && await FoodBarcodes.Own(repo, currentUser.UserId, query, ct) is { Count: > 0 } mine)
            return new SearchFoodsOutput(mine.Select(f => f.ToData()).ToList(), [], false);
        var own = isBarcode ? [] : (await repo.ForUser(currentUser.UserId, query, MaxOwnResults, ct)).ToList();
        // Your foods under another language's name: "banaan" finds "Bananas, raw", "chicken" finds "Kipfilet".
        if (!isBarcode && words is not null)
            foreach (var variant in words.Variants(query, input.Language))
                foreach (var food in await repo.ForUser(currentUser.UserId, variant, MaxOwnResults, ct))
                    if (own.Count < MaxOwnResults && own.All(o => o.Id != food.Id) && StartsAWord(food.Name, variant)) own.Add(food);

        IReadOnlyList<FoodCandidate> found;
        var unavailable = false;
        // The user's food region (#264); empty = the server's default.
        var preferences = (await uow.Repo<IUserRepository>().ById(currentUser.UserId)) is { HasValue: true } user ? user.Value.Preferences : null;
        var country = preferences?.FoodCountry ?? "";
        // One "Water" for every plain water, while water tracking is on; off, water is a food like any other.
        var oneWater = !isBarcode && preferences is { NutritionModule: true, WaterTracking: true };
        try
        {
            if (isBarcode)
                found = await database.ByBarcode(query, ct) is { } product ? [product] : [];
            else if (input.LocalOnly)
                // A guess at a typo waits for the products: they may well have what was typed.
                found = generic is not null && await generic.Search(query, MaxProducts / 2, language: input.Language, ct: ct) is { Guessed: false } local ? local.Found : [];
            else
                (found, unavailable, _) = await database.Search(query, MaxProducts, country.Length > 0 ? country : null, input.Language, ct);
        }
        catch (FoodDatabaseUnavailableException e)
        {
            logger.LogWarning("Food database unavailable, own foods only | User: {UserId} - Reason: {Reason}", currentUser.UserId, e.Message);
            found = [];
            unavailable = true;
        }

        // Without the database a barcode can still be one of the user's saved products.
        var wanted = isBarcode
            ? [(FoodSource.OpenFoodFacts, query)]
            : found.Select(p => (p.Source, p.ExternalId)).Distinct().ToList();
        var copied = new HashSet<(FoodSource, string)>();
        foreach (var bySource in wanted.GroupBy(w => w.Item1))
        {
            var copies = await repo.WithExternalIds(currentUser.UserId, bySource.Key, bySource.Select(w => w.Item2).ToList(), ct);
            foreach (var copy in copies)
            {
                copied.Add((bySource.Key, copy.ExternalId!));
                if (own.All(o => o.Id != copy.Id)) own.Add(copy);
            }
        }

        // The other records of a product you saved (another barcode, other calories) would only compete with your copy.
        var saved = own.Where(f => f.ExternalId is not null).Select(f => (f.Source, Identity: FoodIdentity.Of(f.Name, f.Brand))).ToList();
        var products = found
            .Where(p => !copied.Contains((p.Source, p.ExternalId)))
            // A scan may be of a product nobody finished: the form then asks for the rest. A list has no room for those.
            .Where(p => isBarcode || LabelCheck.Usable(p))
            .Where(p => isBarcode || !saved.Any(s => s.Source == p.Source && s.Identity.Covers(FoodIdentity.Of(p.Name, p.Brand))))
            .DistinctBy(p => (p.Source, p.ExternalId))
            .Select(p => p.ToData())
            .ToList();

        if (oneWater)
        {
            // Still, sparkling, tap and the like are all "Water": hide the variants from search (a day that logged one still shows it).
            own.RemoveAll(f => f.Source == FoodSource.Generic && !f.IsDrinkingWater && DrinkingWater.IsVariant(f.Name));
            products.RemoveAll(p => p.Source == nameof(FoodSource.Generic) && p.ExternalId != Food.DrinkingWaterId && DrinkingWater.IsVariant(p.Name));
            if (DrinkingWater.IsQuery(query) && !own.Any(f => f.IsDrinkingWater))
                products.Insert(0, DrinkingWater.Candidate.ToData());
        }

        return new SearchFoodsOutput(own.Select(f => f.ToData()).ToList(), products, unavailable);
    }

    /// <summary>
    /// Whether each word of the translation starts a word of the food's own name. Its brand and the middle of a word don't
    /// count: "melk" is milk, not Milka's cookies.
    /// </summary>
    private static bool StartsAWord(string name, string variant)
    {
        var words = FoodIdentity.Words(name);
        return FoodIdentity.Words(variant).All(v => words.Any(w => w.StartsWith(v, StringComparison.Ordinal)));
    }
}
