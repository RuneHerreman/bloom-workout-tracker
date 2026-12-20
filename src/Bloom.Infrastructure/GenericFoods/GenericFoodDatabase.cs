using System.Collections.Concurrent;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Infrastructure.Persistence;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>A generic food's id and English name.</summary>
public sealed record FoodName(string Id, string Name);

/// <summary>
/// Generic whole foods ("Bananas, raw") from the local table the import fills. Never calls out, so it's always up;
/// an empty table (import not run) just finds nothing. Has no barcodes.
/// </summary>
public sealed class GenericFoodDatabase(DomainDbContext context) : IFoodDatabase, IGenericFoods
{
    /// <summary>How many rows matching every word are ranked; the shortest names, since those are the plain foods.</summary>
    private const int Pool = 300;

    /// <summary>The <see cref="Rank"/> match from which a word typed isn't a word of the name, or the start of one.</summary>
    private const int InsideAnotherWord = 2;

    public async Task<FoodSearchResult> Search(string query, int limit, string? country = null, string? language = null, CancellationToken ct = default)
    {
        var typed = Words(query);
        query = EuropeanFoodWords.ToUsda(query, language);
        var words = Words(query);
        if (words.Count == 0 || limit <= 0) return new FoodSearchResult([]);

        // BLS and Ciqual foods are also found by their German or French name, as typed ("Quark", "fromage blanc"),
        // next to the English words the query was turned into (#275, #276).
        var sets = typed.Count > 0 && !typed.SequenceEqual(words) ? new List<List<string>> { words, typed } : [words];
        var pool = new List<GenericFood>();
        foreach (var set in sets)
            pool.AddRange(await WithEvery(set).OrderBy(f => f.Name.Length).ThenBy(f => f.Name).Take(Pool).ToListAsync(ct));
        pool = pool.DistinctBy(f => f.Id).ToList();
        if (pool.Count == 0) return new FoodSearchResult(await Fuzzy(query, limit, language, ct), Guessed: true);

        // A word inside another is another food: "kip" isn't skipjack.
        var ranked = pool
            .Select(f => (Food: f, Rank: BestRank(f, sets)))
            .Where(x => x.Rank.Match < InsideAnotherWord)
            .OrderBy(x => x.Rank)
            .ThenBy(x => x.Food.Name.Length)
            .ThenBy(x => x.Food.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Food.Kcal is null)
            .ThenBy(x => x.Food.Id, StringComparer.Ordinal)
            .DistinctBy(x => FoodIdentity.Of(x.Food.Name).Core)   // USDA's two datasets share some names
            .Take(limit)
            .Select(x => ToCandidate(x.Food, language))
            .ToList();
        return new FoodSearchResult(ranked);
    }

    /// <summary>
    /// Only whole words (plurals too) of a name that leads with them, so "skyr" or "coca cola" never becomes something
    /// close. Ordered by <see cref="MealRank"/>.
    /// </summary>
    public async Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default)
    {
        var words = Words(EuropeanFoodWords.ToUsda(name, language)).Select(Singular).ToList();
        if (words.Count == 0 || limit <= 0) return [];
        // Every match is read (only its name): the cooked cuts USDA names at length are the ones a meal means.
        var all = await MealMatches(words).ToListAsync(ct);
        var ids = all
            .Select(f => (Food: f, Rank: Rank(f.Name, words)))
            .Where(x => x.Rank is { Match: 0, Branded: 0, Lead: 0 })
            .OrderBy(x => MealRank(x.Food.Name, words))
            .ThenBy(x => x.Food.Name.Length)
            .ThenBy(x => x.Food.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Food.Id, StringComparer.Ordinal)
            .DistinctBy(x => FoodIdentity.Of(x.Food.Name).Core)
            .Take(limit)
            .Select(x => x.Food.Id)
            .ToList();
        return await ByIds(ids, language, ct);
    }

    /// <summary>The columns <see cref="ForMeal"/> ranks on, of every food with all the words.</summary>
    public IQueryable<FoodName> MealMatches(IEnumerable<string> words) => WithEvery(words).Select(f => new FoodName(f.Id, f.Name));

    /// <summary>The whole rows of the picked foods, in the order picked.</summary>
    private async Task<List<FoodCandidate>> ByIds(List<string> ids, string? language, CancellationToken ct)
    {
        if (ids.Count == 0) return [];
        var foods = await context.GenericFoods.AsNoTracking().Where(f => ids.Contains(f.Id)).ToListAsync(ct);
        return ids.Select(id => ToCandidate(foods.First(f => f.Id == id), language)).ToList();
    }

    public IQueryable<GenericFood> WithEvery(IEnumerable<string> words)
    {
        var q = context.GenericFoods.AsNoTracking();
        foreach (var word in words)
        {
            var pattern = $"%{word.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            q = q.Where(f => EF.Functions.ILike(f.Name, pattern, "\\") || (f.LocalName != null && EF.Functions.ILike(f.LocalName, pattern, "\\")));
        }
        return q;
    }

    /// <summary>The best <see cref="Rank"/> of a food's names (English and the dataset's own) against each way of reading the query.</summary>
    private static (int Match, int Branded, int Offal, int Partial, int Lead, int NotRaw) BestRank(GenericFood f, IEnumerable<List<string>> sets) =>
        sets.SelectMany(set => new[] { Rank(f.Name, set) }.Concat(f.LocalName is null ? [] : [Rank(f.LocalName, set)])).Min();

    private static string Singular(string word) =>
        word.Length > 4 && word.EndsWith("ies", StringComparison.Ordinal) ? word[..^3] + "y"
        : word.Length > 4 && word.EndsWith("oes", StringComparison.Ordinal) ? word[..^2]
        : word.Length > 3 && word.EndsWith('s') && !word.EndsWith("ss", StringComparison.Ordinal) ? word[..^1]
        : word;

    /// <summary>
    /// How likely a food is the one meant in a meal, best (lowest) first: not made into something else ("Rice flour",
    /// "Chicken, breaded") unless asked; meat, fish, grains and pulses cooked and the rest raw, unless the words say which;
    /// then the plainest name (fewest parts).
    /// </summary>
    public static (int Offal, int Processed, int State, int Parts) MealRank(string name, IReadOnlyList<string> words)
    {
        var nameWords = Words(name);
        bool Asked(string w) => words.Contains(w) || words.Contains(Singular(w));
        var offal = nameWords.Any(n => Offal.Contains(n) && !Asked(n)) ? 1 : 0;
        var processed = nameWords.Count(n => Processed.Contains(n) && !Asked(n));
        var cooked = nameWords.Contains("cooked") || nameWords.Contains("boiled");
        var raw = nameWords.Contains("raw") || nameWords.Contains("dry") || nameWords.Contains("uncooked");
        var eatenCooked = nameWords.Any(EatenCooked.Contains);
        var state = eatenCooked ? (cooked ? 0 : raw ? 2 : 1) : (raw ? 0 : cooked ? 1 : 2);
        return (offal, processed, state, name.Count(c => c == ','));
    }

    /// <summary>Words that make it another food than the plain one.</summary>
    private static readonly HashSet<string> Processed =
        ["flour", "bran", "germ", "starch", "crackers", "cracker", "cake", "cakes", "chips", "puffed", "noodles", "milk", "oil",
         "sauce", "soup", "juice", "babyfood", "breaded", "fried", "canned", "frozen", "dried", "dehydrated", "powder",
         "pickled", "smoked", "cured", "salad", "spread", "roll", "nuggets", "patty", "sausage", "bologna", "deli",
         "luncheon", "leaves", "skin", "fat", "sprouted", "glutinous", "imitation", "substitute", "brown", "wild"];

    private static readonly HashSet<string> EatenCooked =
        ["rice", "pasta", "spaghetti", "macaroni", "noodles", "quinoa", "couscous", "bulgur", "lentils", "beans", "chickpeas",
         "potato", "potatoes", "chicken", "turkey", "beef", "pork", "lamb", "veal", "duck", "fish", "salmon", "cod", "tuna",
         "shrimp", "crustaceans", "mollusks", "egg"];

    /// <summary>
    /// Nothing matched as typed: forgive typos ("chiken brest", "brocoli"), closest first, then ranked like the words
    /// that were probably meant (<see cref="Rank"/>), shorter names first. The names are kept in memory per database, read again when the table's size changes (an import).
    /// </summary>
    private async Task<List<FoodCandidate>> Fuzzy(string query, int limit, string? language, CancellationToken ct)
    {
        var words = FuzzyWords.Words(query);
        if (words.Count == 0) return [];
        var key = context.Database.GetConnectionString() ?? "";
        var count = await context.GenericFoods.CountAsync(ct);
        if (!Names.TryGetValue(key, out var cached) || cached.Count != count)
        {
            var rows = await context.GenericFoods.AsNoTracking().Select(f => new { f.Id, f.Name }).ToListAsync(ct);
            cached = (count, rows.Select(r => (r.Id, r.Name, FuzzyWords.Words(r.Name))).ToList());
            Names[key] = cached;
        }
        var ids = cached.Names
            .Select(n => (n.Id, n.Name, n.Words, Edits: FuzzyWords.Distance(words, n.Words)))
            .Where(n => n.Edits != null)
            .OrderBy(n => n.Edits).ThenBy(n => Rank(n.Name, FuzzyWords.Meant(words, n.Words))).ThenBy(n => n.Name.Length).ThenBy(n => n.Name, StringComparer.Ordinal)
            .DistinctBy(n => FoodIdentity.Of(n.Name).Core)
            .Take(limit)
            .Select(n => n.Id)
            .ToList();
        return await ByIds(ids, language, ct);
    }

    private static readonly ConcurrentDictionary<string, (int Count, List<(string Id, string Name, List<string> Words)> Names)> Names = new();

    public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) => Task.FromResult<FoodCandidate?>(null);

    /// <summary>
    /// How well a name fits the query, best first:
    /// <list type="number">
    /// <item>every word is a whole word of the name, plurals included ("egg" in "Egg, whole"; "apple" in "Apples"),
    /// before a word that only starts one ("Eggnog"), before one inside another ("Peanut butter" for "nut");</item>
    /// The last word is the one still being typed, so a name word it starts counts as a match too ("chick" finds
    /// "Chicken" as well as "CHICK-FIL-A").</item>
    /// <item>plain foods before restaurant and branded ones, which USDA writes in capitals ("APPLEBEE'S, chili");</item>
    /// <item>meat before offal ("Chicken, ground" before "Chicken, giblets"), unless the query asks for it;</item>
    /// <item>every word typed in full before a word only started ("Egg, whole" before "Eggnog" for "egg");</item>
    /// <item>the first word leads the name, or follows a USDA category ("Bananas, raw", "Fish, salmon", "Cheese, cheddar"),
    /// before names where it comes later ("Babyfood, fruit, bananas", "Crackers, milk");</item>
    /// <item>raw before prepared ("Fish, salmon, chum, raw" before "Salmon nuggets, breaded").</item>
    /// </list>
    /// </summary>
    public static (int Match, int Branded, int Offal, int Partial, int Lead, int NotRaw) Rank(string name, IReadOnlyList<string> words)
    {
        var nameWords = Words(name);
        var fits = words.Select(w => nameWords.Count == 0 ? 3 : nameWords.Min(n => Fit(n, w))).ToList();
        var match = fits.Count == 0 ? 3 : fits.Select((f, i) => i == fits.Count - 1 && f == 1 ? 0 : f).Max();
        var partial = fits.Any(f => f > 0) ? 1 : 0;
        var offal = nameWords.Any(n => Offal.Contains(n) && !words.Contains(n)) ? 1 : 0;
        var lead = nameWords.Count == 0 || words.Count == 0 ? 3
            : Fit(nameWords[0], words[0]) == 0 || (Categories.Contains(nameWords[0]) && nameWords.Count > 1 && Fit(nameWords[1], words[0]) == 0) ? 0
            : Fit(nameWords[0], words[0]) == 1 ? 1
            : 2;
        var branded = name.Split(' ', ',', '(', ')').Any(w => w.Length >= 4 && w != "USDA" && w.Count(char.IsLetter) >= 3
                                                             && w.Where(char.IsLetter).All(char.IsUpper)) ? 1 : 0;
        var notRaw = nameWords.Contains("raw") ? 0 : 1;
        return (match, branded, offal, partial, lead, notRaw);
    }

    /// <summary>Parts most people don't mean when they type "chicken" or "beef".</summary>
    private static readonly HashSet<string> Offal =
        ["giblets", "liver", "livers", "heart", "hearts", "gizzard", "gizzards", "kidney", "kidneys", "tongue", "feet",
         "brain", "brains", "lungs", "spleen", "pancreas", "tripe", "thymus", "sweetbreads", "chitterlings"];

    /// <summary>Words USDA puts before the food itself ("Fish, salmon, pink, raw").</summary>
    private static readonly HashSet<string> Categories =
        ["fish", "cheese", "nuts", "seeds", "spices", "beverages", "crustaceans", "mollusks", "game", "cereals", "alcoholic"];

    /// <summary>0: the same word, or its plural; 1: the name's word starts with it; 2: it's inside; 3: not there.</summary>
    private static int Fit(string nameWord, string word) =>
        nameWord == word || nameWord == word + "s" || nameWord == word + "es" || word == nameWord + "s"
        || (word.EndsWith('y') && nameWord == word[..^1] + "ies") ? 0
        : nameWord.StartsWith(word, StringComparison.Ordinal) ? 1
        : nameWord.Contains(word, StringComparison.Ordinal) ? 2
        : 3;

    public static List<string> Words(string text) =>
        text.ToLowerInvariant()
            .Split(text.Where(c => !char.IsLetterOrDigit(c)).Distinct().ToArray(), StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w.Length >= 2)
            .Distinct()
            .ToList();

    private static string Shorten(string name) =>
        name.Length <= Food.MaxNameLength ? name : name[..(Food.MaxNameLength - 1)].TrimEnd() + "…";

    public static FoodCandidate ToCandidate(GenericFood f, string? language = null) => new(
        f.Id,
        Shorten(NameIn(f, language)),
        Brand: null,
        new FoodCandidateNutrients(f.Kcal, f.ProteinG, f.CarbsG, f.FatG, f.FibreG, f.Other),
        ServingGrams: null,
        FoodSource.Generic,
        f.Dataset,
        Portions(f));

    /// <summary>BLS foods show their German name to someone using Bloom in German, Ciqual's their French one; else as <see cref="FoodNames.Local"/>.</summary>
    private static string NameIn(GenericFood f, string? language) =>
        f.LocalName is not null && language == GenericFoodLanguages.Of(f.Dataset) ? f.LocalName : FoodNames.Local(f.Name, language);

    /// <summary>
    /// The dataset's portions, then what such a food usually weighs in a unit the dataset has no portion for ("slice",
    /// "cherry tomato"), marked as an estimate (#277).
    /// </summary>
    private static List<FoodCandidatePortion> Portions(GenericFood f)
    {
        var own = f.Portions
            .Where(p => p.Grams is > 0 and <= ServingSize.MaxGrams && p.Name.Length is > 0 and <= ServingSize.MaxNameLength)
            .DistinctBy(p => p.Name)
            .Take(Food.MaxServings)
            .Select(p => new FoodCandidatePortion(p.Name, p.Grams))
            .ToList();
        var missing = TypicalPortions.For(f.Name)
            .Where(t => !own.Any(o => o.Name.Contains(t.Name[(t.Name.LastIndexOf(' ') + 1)..], StringComparison.OrdinalIgnoreCase)));
        return [.. own.Concat(missing).Take(Food.MaxServings)];
    }
}
