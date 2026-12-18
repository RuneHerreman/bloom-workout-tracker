using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date.</param>
/// <param name="At">The time being logged for, so the amount you usually have then is used.</param>
/// <param name="Language">The language the app is in ("nl", "fr", "de", "en"); null when unknown.</param>
public sealed record ParseMealTextInput(string Text, DateOnly Today, DateTime? At = null, string? Language = null);

/// <param name="Parts">In the order written; empty when the setting is off.</param>
public sealed record ParseMealTextOutput(IReadOnlyList<ParsedPartData> Parts);

/// <param name="Text">The part as written.</param>
/// <param name="Name">The food's name in it, to search for when nothing matched.</param>
/// <param name="Match">What matched (the saved meal's or food's name); null when nothing did.</param>
/// <param name="Items">What goes on the plate: one food, or a saved meal's items.</param>
/// <param name="Generic">For a part none of your own foods match: the best generic foods, the first goes on the plate (#218).
/// When no generic food matches, the best Open Food Facts product for it, as a guess to confirm: its <c>Source</c> says so (#277).</param>
/// <param name="Others">When one of your own foods matched: the others of yours that fit the words, closest first, to swap to (#279).</param>
public sealed record ParsedPartData(
    string Text, string Name, string? Match, IReadOnlyList<ParsedItemData> Items, IReadOnlyList<ParsedGenericData> Generic,
    IReadOnlyList<FoodData> Others);

/// <param name="Food">Null for a saved quick add, which only has its name and values.</param>
public sealed record ParsedItemData(
    FoodData? Food, string Name, decimal? Grams, string? ServingName, decimal? ServingCount, NutrientsData? Nutrients = null);

/// <summary>A generic food not saved to your foods yet, with the amount written worked out for its own portions.</summary>
public sealed record ParsedGenericData(ProductData Food, decimal Grams, string? ServingName, decimal? ServingCount);

/// <summary>
/// Matches what was typed against your saved meals, then recently logged foods, then your own foods (#135), and for
/// the rest looks up generic foods (#218), and for a part nothing generic matches, Open Food Facts for a guess (#277).
/// "Coffee with milk" is tried as one dish before coffee and milk apart. Nothing is saved or logged: the client puts the result on the plate.
/// </summary>
public class ParseMealText(
    IUnitOfWork uow, ICurrentUser currentUser, IMealTextParser parser,
    IUseCase<ListSavedMealsInput, ListSavedMealsOutput> savedMeals,
    IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> recentFoods,
    IUseCase<ListFoodsInput, ListFoodsOutput> ownFoods,
    IGenericFoods genericFoods, IFoodDatabase foodDatabase, ILogger<ParseMealText> logger, IFoodWords? foodWords = null) : IUseCase<ParseMealTextInput, ParseMealTextOutput>
{
    /// <summary>The one on the plate and the ones to swap to.</summary>
    public const int MaxGeneric = 5;

    public async Task<ParseMealTextOutput> Execute(ParseMealTextInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue || !user.Value.Preferences.NutritionModule || !user.Value.Preferences.DescribeMeal)
            return new ParseMealTextOutput([]);

        var meals = (await savedMeals.Execute(new ListSavedMealsInput(), ct)).Meals;
        var recent = (await recentFoods.Execute(new GetRecentFoodsInput(input.Today, input.At), ct)).Foods;
        var foods = (await ownFoods.Execute(new ListFoodsInput(), ct)).Foods;

        var country = user.Value.Preferences.FoodCountry;
        var parts = new List<ParsedPartData>();
        var available = true;
        var parsed = parser.Parse(input.Text);
        for (var i = 0; i < parsed.Count; i++)
        {
            var part = parsed[i];
            // "koffie met melk": the two together first, as one dish, unless something of yours is called so.
            if (part.With is not null && i + 1 < parsed.Count)
            {
                var whole = part with { Text = part.WithText ?? part.Text, Name = part.With, With = null };
                var ownWhole = Match(whole);
                if (ownWhole.Match is null && available && await Generic(whole) is { Count: > 0 } together)
                    ownWhole = ownWhole with { Match = together[0].Food.Name, Generic = together };
                if (ownWhole.Match is not null)
                {
                    parts.Add(ownWhole);
                    i++;
                    continue;
                }
            }

            var own = Match(part);
            if (own.Match is null && available && await Generic(part) is { Count: > 0 } generic)
                own = own with { Match = generic[0].Food.Name, Generic = generic };
            else if (own.Match is null && available && await Guess(part) is { Count: > 0 } guess)
                own = own with { Match = guess[0].Food.Name, Generic = guess };
            parts.Add(own);
        }
        return new ParseMealTextOutput(parts);

        // What nothing generic has (a brand product like "wortelwrap"): Open Food Facts' best product in the person's region.
        async Task<IReadOnlyList<ParsedGenericData>> Guess(MealTextPart part)
        {
            try
            {
                var found = await foodDatabase.Search(part.Name, MaxGeneric, country.Length > 0 ? country : null, input.Language, ct);
                return [.. found.Found
                    .Where(c => c.Source == FoodSource.OpenFoodFacts)
                    .Select(c => c.ToData())
                    .Where(p => p.Complete && PlausibleGuess(p.Name, part.Name))
                    .Take(1)
                    .Select(p =>
                    {
                        var (grams, serving, count) = Amount(part, p.Servings, usual: null);
                        return new ParsedGenericData(p, grams, serving, count);
                    })];
            }
            catch (FoodDatabaseUnavailableException e)
            {
                logger.LogWarning("Open Food Facts unavailable, no guess for a part | Reason: {Reason}", e.Message);
                return [];
            }
        }

        async Task<IReadOnlyList<ParsedGenericData>> Generic(MealTextPart part)
        {
            try
            {
                return [.. (await genericFoods.ForMeal(part.Name, MaxGeneric, input.Language, ct))
                    .Select(c => c.ToData())
                    .Where(p => p.Complete)
                    .Select(p =>
                    {
                        var (grams, serving, count) = Amount(part, p.Servings, usual: null);
                        return new ParsedGenericData(p, grams, serving, count);
                    })];
            }
            catch (FoodDatabaseUnavailableException e)
            {
                available = false;
                logger.LogWarning("Food database unavailable, own foods only | Reason: {Reason}", e.Message);
                return [];
            }
        }

        ParsedPartData Match(MealTextPart part)
        {
            // An amount can't be applied to a whole saved meal, so a meal only matches by its full name.
            if (meals.FirstOrDefault(m => Key(m.Name) == Key(part.Name)) is { } meal)
                return new ParsedPartData(part.Text, part.Name, meal.Name, [.. meal.Items.Select(i => new ParsedItemData(
                    foods.FirstOrDefault(f => f.Id == i.FoodId), i.Name, i.Grams, i.ServingName, i.ServingCount, i.Nutrients))], [], []);

            var ranked = Ranked(recent.Select(r => r.Food), foods, part);
            // "banaan" for your "Bananas, raw", "chicken breast" for your "Kipfilet".
            if (ranked.Count == 0 && foodWords is not null)
                foreach (var variant in foodWords.Variants(part.Name, input.Language))
                    if ((ranked = Ranked(recent.Select(r => r.Food), foods, part with { Name = variant, Text = variant })).Count > 0) break;
            var food = ranked.FirstOrDefault();
            if (food is null) return new ParsedPartData(part.Text, part.Name, null, [], [], []);
            var (grams, serving, count) = Amount(part, food.Servings, recent.FirstOrDefault(r => r.Food.Id == food.Id));
            return new ParsedPartData(part.Text, part.Name, food.Name, [new ParsedItemData(food, food.Name, grams, serving, count)], [], [.. ranked.Skip(1).Take(MaxOthers)]);
        }
    }

    private const int GuessExtraWords = 1;

    /// <summary>
    /// A product is only a fair guess for what was typed when it is that thing: every word asked for is in its name and it
    /// adds at most a word. "Lay's Oven Baked Grilled Paprika" is not "paprika": no guess beats a wrong one.
    /// </summary>
    private static bool PlausibleGuess(string productName, string asked)
    {
        var name = Key(productName).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var words = Key(asked).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return words.Length > 0 && words.All(name.Contains) && name.Length <= words.Length + GuessExtraWords;
    }

    /// <summary>Foods with more words than asked for, beyond which it is another food ("Lay's Oven Baked Grilled Paprika" is not "paprika").</summary>
    private const int MaxExtraWords = 2;

    /// <summary>The other foods of yours offered to swap to.</summary>
    public const int MaxOthers = 4;

    /// <summary>
    /// Your foods for what was written, closest first, recently eaten before the rest only between equals: the same
    /// name, a name made only of the words written ("mini paprika" finds "Mini Paprika", not a recent snack that has paprika
    /// in its name), then the one that adds the fewest words. A food that adds more than <see cref="MaxExtraWords"/> is not it.
    /// </summary>
    private static List<FoodData> Ranked(IEnumerable<FoodData> recent, IEnumerable<FoodData> foods, MealTextPart part)
    {
        var key = Key(part.Name);
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0) return [];
        var written = Key(part.Text).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return recent.Concat(foods).DistinctBy(f => f.Id)
            .Select((f, order) => (Food: f, Order: order, Name: Key(f.Name).Split(' ', StringSplitOptions.RemoveEmptyEntries)))
            .Where(x => words.All(x.Name.Contains) && x.Name.Length <= words.Length + MaxExtraWords)
            .OrderBy(x => string.Join(' ', x.Name) == key ? 0 : x.Name.All(written.Contains) ? 1 : 2)
            .ThenBy(x => x.Name.Length)
            .ThenBy(x => x.Order)
            .Select(x => x.Food)
            .ToList();
    }

    /// <summary>Lower case and singular, so "2 eggs" finds "Egg".</summary>
    private static string Key(string name) => string.Join(' ', name.ToLowerInvariant()
        .Split([' ', ',', '(', ')', '-'], StringSplitOptions.RemoveEmptyEntries)
        .Select(w => w.Length > 3 && w.EndsWith("ies", StringComparison.Ordinal) ? w[..^3] + "y"
            : w.Length > 3 && w.EndsWith("oes", StringComparison.Ordinal) ? w[..^2]
            : w.Length > 2 && w.EndsWith('s') && !w.EndsWith("ss", StringComparison.Ordinal) ? w[..^1]
            : w));

    private const decimal TablespoonGrams = 15m;
    private const decimal TeaspoonGrams = 5m;
    private const decimal HandfulGrams = 30m;

    /// <summary>Words of a portion that is a measure, not one of the thing ("1 cup, sliced", "1 tbsp").</summary>
    private static readonly string[] Measures = ["cup", "tbsp", "tsp", "oz", "ml", "fl ", "pint", "bowl", "pack", "package", "can", "serving", "glass", "mug"];

    /// <summary>
    /// Which portion "6 radishes" or "a mini pepper" counts in: one of the thing itself (a slice, a medium one) before a
    /// measure (a cup), the small or large one when the text says so.
    /// </summary>
    private static ServingSizeData? Piece(IReadOnlyList<ServingSizeData> servings, string? size)
    {
        if (servings.Count == 0) return null;
        var pieces = servings.Where(s => !Measures.Any(m => s.Name.Contains(m, StringComparison.OrdinalIgnoreCase))).ToList();
        if (pieces.Count == 0) pieces = [.. servings];
        string[] wanted = size switch { "small" => ["mini", "small"], "large" => ["large", "big"], _ => [] };
        return pieces.FirstOrDefault(s => wanted.Any(w => s.Name.Contains(w, StringComparison.OrdinalIgnoreCase))) ?? pieces[0];
    }

    private static (decimal Grams, string? ServingName, decimal? ServingCount) Amount(
        MealTextPart part, IReadOnlyList<ServingSizeData> servings, RecentFoodData? usual)
    {
        if (part.Quantity is not { } quantity)
            return usual is not null ? (usual.Grams, usual.ServingName, usual.ServingCount)
                : servings.Count > 0 ? (servings[0].Grams, servings[0].Name, 1) : (100, null, null);
        if (part.Unit is "g" or "ml") return (quantity, null, null);

        var serving = part.Unit is null
            ? Piece(servings, part.Size)
            : servings.FirstOrDefault(s => s.Name.Contains(part.Unit, StringComparison.OrdinalIgnoreCase))
              ?? (part.Unit is "tbsp" or "tsp" or "handful" ? null : Piece(servings, part.Size));
        // A spoon of something that has no spoon portion: a spoon is a spoon.
        if (serving is null && part.Unit is "tbsp" or "tsp" or "handful")
            return (quantity * (part.Unit == "tbsp" ? TablespoonGrams : part.Unit == "tsp" ? TeaspoonGrams : HandfulGrams), null, null);
        return serving is not null
            ? (quantity * serving.Grams, serving.Name, quantity)
            : (quantity * (usual?.Grams ?? 100), null, null);
    }
}
