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

/// <summary>How well a name fits a search (<see cref="GenericFoodDatabase.Rank"/>); compared field by field, lower is better.</summary>
public readonly record struct SearchRank(
    int Match, int Branded, int AnotherFood, int Offal, int Partial, int Lead, int Uncommon, int NotRaw) : IComparable<SearchRank>
{
    public int CompareTo(SearchRank other) => Order(this).CompareTo(Order(other));
    public static bool operator <(SearchRank a, SearchRank b) => a.CompareTo(b) < 0;
    public static bool operator >(SearchRank a, SearchRank b) => a.CompareTo(b) > 0;
    public static bool operator <=(SearchRank a, SearchRank b) => a.CompareTo(b) <= 0;
    public static bool operator >=(SearchRank a, SearchRank b) => a.CompareTo(b) >= 0;

    private static ((int, int, int, int), (int, int, int, int)) Order(SearchRank r) =>
        ((r.Match, r.Branded, r.AnotherFood, r.Offal), (r.Partial, r.Lead, r.Uncommon, r.NotRaw));
}

/// <summary>
/// Generic whole foods ("Bananas, raw") from the local table the import fills. Never calls out, so it's always up;
/// an empty table (import not run) just finds nothing. Has no barcodes.
/// </summary>
public sealed class GenericFoodDatabase(DomainDbContext context) : IFoodDatabase, IGenericFoods
{
    /// <summary>How many rows matching every word are ranked; the shortest names, since those are the plain foods.</summary>
    private const int Pool = 1000;

    /// <summary>The <see cref="Rank"/> match from which a word typed isn't a word of the name, or the start of one.</summary>
    private const int InsideAnotherWord = 2;

    public async Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default)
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
        var dutch = language == "nl" || pool.Count == 0 ? await InDutch(string.Join(' ', typed), words, limit, asEaten: false, ct) : [];
        if (pool.Count == 0 && dutch.Count == 0) return new FoodSearchResult(await Fuzzy(query, limit, language, ct), Guessed: true);

        // A word inside another is another food: "kip" isn't skipjack.
        var ranked = pool
            .Select(f => (Food: f, Rank: BestRank(f, sets)))
            .Where(x => x.Rank.Match < InsideAnotherWord)
            .OrderBy(x => x.Food.Dataset == NevoDataset.Dataset)   // Dutch words have their own list; in English the tables with portions go first
            .ThenBy(x => UsualPlace(x.Food.Name, words))
            .ThenBy(x => x.Rank)
            .ThenBy(x => x.Food.Name.Length)
            .ThenBy(x => x.Food.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Food.Id, StringComparer.Ordinal)
            .DistinctBy(x => FoodIdentity.Of(x.Food.Name).Core)   // USDA's two datasets share some names
            .Take(limit)
            .Select(x => ToCandidate(x.Food, language))
            .ToList();
        var exact = pool.Any(f => UsualPlace(f.Name, words, listed: true) == 0 || BestRank(f, sets) is { Match: 0, Branded: 0, AnotherFood: 0, Offal: 0, Partial: 0, Lead: 0, Uncommon: 0 });
        return new FoodSearchResult(await DutchFirst(dutch, ranked, exact, limit, language, ct));
    }

    /// <summary>
    /// The NEVO foods that are what was typed in Dutch, plainest first: the only dataset with Dutch names, so "karnemelk" needs no
    /// translation. All its names are kept in memory, because a plural or an inverted compound isn't something SQL can match.
    /// </summary>
    private async Task<List<(string Id, DutchFit Fit)>> InDutch(string typed, IReadOnlyCollection<string> usda, int limit, bool asEaten, CancellationToken ct)
    {
        var eatenCooked = usda.Any(w => EatenCooked.Contains(w) || EatenCooked.Contains(Singular(w)));
        return [.. (await DutchFoods(ct))
            .Select(f => (f.Id, Rank: DutchNames.Rank(f, typed, eatenCooked)))
            .Where(x => x.Rank is { Extra: <= DutchNames.MaxExtra })
            .OrderBy(x => x.Rank).ThenBy(x => x.Id, StringComparer.Ordinal)
            .Take(Math.Min(limit, MaxDutchFirst))
            .Select(x => (x.Id, x.Rank!.Value.Plain && (!asEaten || x.Rank.Value.State == 0) ? DutchFit.Food : x.Rank.Value.Partial == 0 ? DutchFit.Kind : DutchFit.HalfTyped))];
    }

    /// <summary>The Dutch foods that go before the rest; the other datasets still show below them.</summary>
    private const int MaxDutchFirst = 6;

    private async Task<List<DutchFood>> DutchFoods(CancellationToken ct)
    {
        var key = context.Database.GetConnectionString() ?? "";
        var count = await context.GenericFoods.CountAsync(f => f.Dataset == NevoDataset.Dataset, ct);
        if (Dutch.TryGetValue(key, out var cached) && cached.Count == count) return cached.Foods;
        var rows = await WithValues().Where(f => f.Dataset == NevoDataset.Dataset).Select(f => new { f.Id, f.Name, f.LocalName, f.Synonyms }).ToListAsync(ct);
        var foods = rows.Select(r => new DutchFood(r.Id, r.LocalName ?? r.Name,
            [.. new[] { r.LocalName ?? r.Name }.Concat((r.Synonyms ?? "").Split('|', StringSplitOptions.RemoveEmptyEntries)).Distinct()])).ToList();
        Dutch[key] = (count, foods);
        return foods;
    }

    private static readonly ConcurrentDictionary<string, (int Count, List<DutchFood> Foods)> Dutch = new();

    /// <summary>
    /// The Dutch foods that are exactly what was typed, then the rest; a Dutch kind of it ("Room zure" for "room") only goes first when
    /// no other table has the plain food (<paramref name="exact"/>). NEVO lists no portions, so its foods take those of the first other food found with some, when
    /// that one is about as dense: what "1 medium" weighs doesn't depend on the table.
    /// </summary>
    private async Task<List<FoodCandidate>> DutchFirst(
        List<(string Id, DutchFit Fit)> found, List<FoodCandidate> rest, bool exact, int limit, string? language, CancellationToken ct)
    {
        var dutch = await ByIds([.. found.Select(f => f.Id)], language, ct);
        bool Same(FoodCandidate a, FoodCandidate b) => a.Per100G.Kcal is { } x && b.Per100G.Kcal is { } y && Math.Abs(x - y) <= Math.Max(MaxKcalApart, y / 4);
        FoodCandidate WithPortions(FoodCandidate food)
        {
            if (rest.FirstOrDefault(r => r.Portions?.Any(p => !p.Name.StartsWith(TypicalPortions.EstimateMark, StringComparison.Ordinal)) == true && Same(food, r)) is not { } like) return food;
            var own = food.Portions ?? [];
            var borrowed = like.Portions!.Where(p => own.All(o => o.Name != p.Name))
                .Select(p => p.Name.StartsWith(TypicalPortions.EstimateMark, StringComparison.Ordinal) ? p : p with { Name = Cut(TypicalPortions.EstimateMark + p.Name) });
            return food with { Portions = [.. own.Concat(borrowed).Take(Food.MaxServings)] };
        }
        IEnumerable<FoodCandidate> Of(DutchFit fit) => dutch.Where(d => found.Any(f => f.Id == d.ExternalId && f.Fit == fit)).Select(WithPortions);
        var others = rest.Where(r => dutch.All(d => d.ExternalId != r.ExternalId)).ToList();
        return [.. Of(DutchFit.Food).Concat(exact ? others.Take(OthersAhead).Concat(Of(DutchFit.Kind)) : Of(DutchFit.Kind).Concat(others.Take(OthersAhead)))
            .Concat(Of(DutchFit.HalfTyped)).Concat(others.Skip(OthersAhead)).Take(limit)];
    }

    /// <summary>How a Dutch food fits what was typed: that food, a kind of it, or one whose name goes on after it.</summary>
    private enum DutchFit { Food, Kind, HalfTyped }

    private const int OthersAhead = 3;
    private const decimal MaxKcalApart = 20;

    private static string Cut(string name) => name.Length <= ServingSize.MaxNameLength ? name : name[..ServingSize.MaxNameLength];

    /// <summary>
    /// Only whole words (plurals too) of a name that leads with them, so "skyr" or "coca cola" never becomes something
    /// close. Ordered by <see cref="MealRank"/>.
    /// </summary>
    public async Task<IReadOnlyList<FoodCandidate>> ForMeal(string name, int limit, string? language = null, CancellationToken ct = default)
    {
        var typed = Words(name).Select(Singular).ToList();
        var usual = Words(EuropeanFoodWords.ToUsda(name, language));
        var words = usual.Select(Singular).ToList();
        if (words.Count == 0 || limit <= 0) return [];
        // Plain spaghetti is only listed dry; on a plate it's cooked pasta, not the squash that leads with its name.
        if (words is ["spaghetti"]) (words, usual) = (["pasta"], ["pasta"]);
        if (words is ["toast"]) (words, usual) = (["bread", "white", "toasted"], ["bread", "white", "toasted"]);
        // Every match is read (only its name): the cooked cuts USDA names at length are the ones a meal means.
        var found = await MealNames(words, ct);
        // The food by its name as typed ("courgette") when the translated one only finds it made into something else.
        if (!typed.SequenceEqual(words) && !Usual.ContainsKey(string.Join(' ', usual)) && !found.Any(f => MealRank(f.Name, words) is { Another: 0, Offal: 0, Extra: 0 })
            && await MealNames(typed, ct) is { Count: > 0 } asTyped)
            (found, words) = (asTyped, typed);
        var ids = found
            .OrderBy(f => f.Id.StartsWith(NevoDataset.IdPrefix, StringComparison.Ordinal))   // as in Search
            .ThenBy(f => UsualPlace(f.Name, usual))
            .ThenBy(f => MealRank(f.Name, words))
            .ThenBy(f => f.Name.Length)
            .ThenBy(f => f.Name, StringComparer.Ordinal)
            .ThenBy(f => f.Id, StringComparer.Ordinal)
            .DistinctBy(f => FoodIdentity.Of(f.Name).Core)
            .Take(limit)
            .Select(f => f.Id)
            .ToList();
        var dutch = language == "nl" || ids.Count == 0 ? await InDutch(name, usual, limit, asEaten: true, ct) : [];
        var exact = found.Any(f => MealRank(f.Name, words) is { Another: 0, Offal: 0, Extra: 0 } || UsualPlace(f.Name, usual, listed: true) == 0);
        return [.. (await DutchFirst(dutch, await ByIds(ids, language, ct), exact, limit, language, ct)).Select(f => WithServing(f, usual))];
    }

    /// <summary>The foods with all the words, whole words only, that lead with one of them: "ground beef" is "Beef, ground".</summary>
    private async Task<List<FoodName>> MealNames(List<string> words, CancellationToken ct) =>
        [.. (await MealMatches(words).ToListAsync(ct)).Where(f => Rank(f.Name, words) is { Match: 0, Branded: 0 } && words.Any(w => Rank(f.Name, [w]).Lead == 0))];

    /// <summary>A cup of margarine is a measure, not a portion.</summary>
    private const decimal HugePortionKcal = 1000;
    private const decimal SmallPiece = 30;

    /// <summary>What one usually has of it comes first, so no amount written isn't the first portion the dataset happens to list.</summary>
    private static FoodCandidate WithServing(FoodCandidate food, IReadOnlyCollection<string> words)
    {
        var own = food.Portions ?? [];
        // One cracker-size slice or one mussel is a unit to count in, not what someone has.
        var serving = TypicalPortions.Serving(words, food.Per100G.Kcal, known: own.Count > 0 && own[0].Grams * (food.Per100G.Kcal ?? 0) / 100 <= HugePortionKcal)
            ?? (own.Count > 0 && own[0].Grams < SmallPiece && own.FirstOrDefault(p => p.Grams >= SmallPiece) is { } bigger
                ? new FoodCandidatePortion($"{TypicalPortions.EstimateMark}1 serving", bigger.Grams) : null);
        if (serving is null) return food;
        return food with { Portions = [serving, .. own.Take(Food.MaxServings - 1)] };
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

    /// <summary>The foods with calories and all three macros: the datasets have some without, and those have nothing to log.</summary>
    private IQueryable<GenericFood> WithValues() => context.GenericFoods.AsNoTracking()
        .Where(f => f.Kcal != null && f.ProteinG != null && f.CarbsG != null && f.FatG != null);

    public IQueryable<GenericFood> WithEvery(IEnumerable<string> words)
    {
        var q = WithValues();
        foreach (var word in words)
        {
            var pattern = $"%{Stem(word).Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            q = q.Where(f => EF.Functions.ILike(f.Name, pattern, "\\") || (f.LocalName != null && EF.Functions.ILike(f.LocalName, pattern, "\\")));
        }
        return q;
    }

    /// <summary>What the singular and the plural share, so "cookies" also reads "Cookie" and "strawberry" "Strawberries"; <see cref="Rank"/> does the rest.</summary>
    private static string Stem(string word) => Singular(word) is { Length: > 4 } one && one.EndsWith('y') ? one[..^1] : Singular(word);

    /// <summary>The best <see cref="Rank"/> of a food's names (English and the dataset's own) against each way of reading the query.</summary>
    private static SearchRank BestRank(GenericFood f, IEnumerable<List<string>> sets) =>
        sets.SelectMany(set => new[] { Rank(f.Name, set) }.Concat(f.LocalName is null ? [] : [Rank(f.LocalName, set)])).Min();

    /// <summary>
    /// What people mean by a word whose plain name is another thing in the datasets: "coffee" is a cup, not the grounds; "beer"
    /// isn't a mix with sparkling wine. The names in the order they're listed, before <see cref="Rank"/> decides the rest.
    /// </summary>
    private static readonly Dictionary<string, string[]> Usual = new(StringComparer.Ordinal)
    {
        ["coffee"] = ["Coffee, brewed", "Coffee, espresso"],
        ["beer"] = ["Beer"],
        ["tea"] = ["Tea, hot, leaf, black", "Tea, hot, leaf, green"],
        ["wine"] = ["Wine, red", "Wine, white", "Wine, rose"],
        ["pasta"] = ["Pasta, cooked"],
        ["rice"] = ["Rice, cooked", "Rice, white, cooked, no added salt"],
        ["peas green"] = ["Pea green, boiled", "Pea green, raw"],
        ["beans kidney"] = ["Beans, kidney, red, mature seeds, cooked, boiled, without salt", "Beans, kidney, all types, mature seeds, cooked, boiled, without salt"],
        ["polenta"] = ["Polenta or maize/corn semolina, cooked, no added salt"],
        ["lamb"] = ["Lamb, meat, cooked (average)"],
        ["pudding"] = ["Puddings, vanilla, ready-to-eat", "Pudding, chocolate"],
        ["toast"] = ["Bread, white, toasted", "Bread, wheat, toasted"],
        ["cream"] = ["Cream, heavy", "Cream, light"],
        ["dates"] = ["Dates, deglet noor", "Dates, medjool"],
        ["spaghetti"] = ["Pasta, dry, enriched, spaghetti", "Pasta, dry, whole grain, spaghetti"],
        ["egg boiled"] = ["Eggs boiled", "Egg, whole, cooked, hard-boiled"],
        ["boiled egg"] = ["Eggs boiled", "Egg, whole, cooked, hard-boiled"],
        ["milk skim"] = ["Milk, fat free (skim)", "Milk, skimmed, UHT"],
        ["quark plain"] = ["Quark, plain, 0% fat", "Quark, plain, 2-3% fat", "Quark, plain, 7-8% fat"],
        ["whey"] = ["Beverages, Protein powder whey based", "Beverages, Whey protein powder isolate"],
        ["protein powder"] = ["Beverages, Protein powder whey based", "Beverages, Whey protein powder isolate", "Beverages, Protein powder soy based"],
    };

    /// <summary>A name's place in <see cref="Usual"/> for these words; every other name shares the last one.</summary>
    private static int UsualPlace(string name, IReadOnlyList<string> words, bool listed = false)
    {
        if (!Usual.TryGetValue(string.Join(' ', words), out var names)) return listed ? 1 : 0;
        var place = Array.IndexOf(names, name);
        return place < 0 ? names.Length : place;
    }

    internal static string Singular(string word) =>
        word.Length > 4 && word.EndsWith("ies", StringComparison.Ordinal) ? word[..^3] + "y"
        : word.Length > 4 && word.EndsWith("oes", StringComparison.Ordinal) ? word[..^2]
        : word.Length > 3 && word.EndsWith('s') && !word.EndsWith("ss", StringComparison.Ordinal) ? word[..^1]
        : word;

    /// <summary>
    /// How likely a food is the one meant in a meal, best (lowest) first. The same idea as <see cref="Rank"/>: not another food
    /// named after it ("Chicken egg") or made of it ("Rice flour", "Chicken, breaded") unless asked, and the fewest words nobody
    /// asked for, so the survey's plain "Butter", "Soup" and "Cookie" come before "Butter bean". Then as it's eaten: meat, fish,
    /// grains and pulses cooked, nothing dry; then the plainest name (fewest parts).
    /// </summary>
    public static (int Another, int Offal, int Extra, int State, int Parts) MealRank(string name, IReadOnlyList<string> words)
    {
        var nameWords = Words(name);
        bool Asked(string w) => words.Contains(w) || words.Contains(Singular(w)) || words.Any(q => Singular(q) == Singular(w));
        var offal = nameWords.Any(n => Offal.Contains(n) && !Asked(n)) ? 1 : 0;
        var another = nameWords.Any(n => (Processed.Contains(n) || AnotherFood.Contains(n)) && !Asked(n)) ? 1 : 0;
        if (nameWords.Contains("white") && nameWords.Any(n => n is "egg" or "eggs") && !Asked("white")) another = 1;
        var extra = nameWords.Where((n, i) => !IsEveryday(n, i) && !Prepared.Contains(n) && !n.All(char.IsDigit) && !Asked(n)).Count();
        var cooked = nameWords.Contains("cooked") || nameWords.Contains("boiled");
        var dry = nameWords.Contains("dry") && !nameWords.Contains("roasted");
        var raw = nameWords.Contains("raw") || nameWords.Contains("uncooked");
        var eatenCooked = nameWords.Any(n => EatenCooked.Contains(n) && Asked(n));
        var state = dry ? 3 : eatenCooked ? (cooked ? 0 : raw ? 2 : 1) : cooked ? 1 : 0;
        return (another, offal, extra, state, name.Count(c => c == ','));
    }

    /// <summary>Words that make it another food than the plain one.</summary>
    private static readonly HashSet<string> Processed =
        ["flour", "bran", "germ", "starch", "crackers", "cracker", "cake", "cakes", "chips", "puffed", "noodles", "milk", "oil",
         "sauce", "soup", "juice", "babyfood", "breaded", "fried", "canned", "frozen", "dried", "dehydrated", "powder", "noodle", "noodles", "baby", "roe",
         "pickled", "smoked", "cured", "salad", "spread", "roll", "nuggets", "patty", "sausage", "bologna", "deli",
         "luncheon", "leaves", "skin", "fat", "sprouted", "glutinous", "imitation", "substitute", "brown", "wild"];

    /// <summary>Ways to prepare it, which leave it the same food.</summary>
    private static readonly HashSet<string> Prepared =
        ["roasted", "grilled", "baked", "broiled", "braised", "stewed", "steamed", "dry", "heat", "moist", "uncooked", "drained", "salt", "enriched", "hot"];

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
            var rows = await WithValues().Select(f => new { f.Id, f.Name }).ToListAsync(ct);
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
    /// <item>the food itself before another one made of it or named after it ("Milk, whole" before "Milk chocolate", "Chicken,
    /// meat" before "Chicken egg"), unless the query asks for it;</item>
    /// <item>meat before offal ("Chicken, ground" before "Chicken, giblets"), unless the query asks for it;</item>
    /// <item>every word typed in full before a word only started ("Egg, whole" before "Eggnog" for "egg");</item>
    /// <item>the first word leads the name, or follows a USDA category ("Bananas, raw", "Fish, salmon", "Cheese, cheddar"),
    /// before names where it comes later ("Babyfood, fruit, bananas", "Crackers, milk");</item>
    /// <item>the everyday kind ("Chicken breast", "Milk, whole") before the rest ("Milk, malted"), fewest words nobody asked for first;</item>
    /// <item>raw before prepared ("Fish, salmon, chum, raw" before "Salmon nuggets, breaded").</item>
    /// </list>
    /// </summary>
    public static SearchRank Rank(string name, IReadOnlyList<string> words)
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
        bool Asked(string w) => words.Any(q => Fit(w, q) <= 1 || Fit(q, w) == 0);
        var another = nameWords.Any(n => AnotherFood.Contains(n) && !Asked(n)) ? 1 : 0;
        var uncommon = nameWords.Where((n, i) => !IsEveryday(n, i) && !n.All(char.IsDigit) && !Asked(n)).Count();
        // The white is a part of the egg, not a white one.
        if (nameWords.Contains("white") && nameWords.Any(n => n is "egg" or "eggs") && !Asked("white")) another = 1;
        // Nobody means milk straight from the cow; for everything else raw is the plain food.
        var notRaw = nameWords.Contains("raw") != nameWords.Contains("milk") ? 0 : 1;
        return new SearchRank(match, branded, another, offal, partial, lead, uncommon, notRaw);
    }

    /// <summary>Words that make a name another food than the word typed: made of it, or only named after it.</summary>
    private static readonly HashSet<string> AnotherFood =
        ["egg", "eggs", "yolk", "yolks", "chocolate", "bar", "bars", "cake", "cakes", "bread", "flour", "bran", "germ", "starch", "chips", "crackers",
         "cracker", "cookie", "cookies", "pie", "pudding", "soup", "sauce", "juice", "babyfood", "infant", "formula", "human", "substitute", "imitation",
         "dessert", "desserts", "shake", "gravy", "candy", "candies", "dumpling", "dumplings", "salad", "sandwich", "spread", "nuggets", "patty",
         "sausage", "bologna", "luncheon", "dressing", "oil", "syrup", "liqueur", "ice", "broth", "bouillon", "dried", "dehydrated", "powder", "noodle", "noodles", "baby", "roe",
         "breaded", "pizza", "muffin", "muffins", "pancakes", "waffles", "croissant", "stew", "casserole", "pickled", "leaves"];

    /// <summary>A category only leads: "Cheese, feta" is plain, "Macaroni and cheese" is a dish.</summary>
    private static bool IsEveryday(string word, int index) => Everyday.Contains(word) && (index == 0 || !Categories.Contains(word));

    /// <summary>Words that don't make a food an unusual one: the everyday cuts and kinds, and how it's prepared.</summary>
    private static readonly HashSet<string> Everyday =
        ["raw", "cooked", "boiled", "fresh", "plain", "whole", "white", "meat", "only", "breast", "fillet", "filet", "ground", "minced", "skinless",
         "boneless", "without", "with", "skin", "and", "reduced", "low", "lowfat", "nonfat", "skim", "skimmed", "semi", "fat", "all", "types",
         "average", "food", "regular", "unsalted", "salted", "ripe", "flesh", "peeled", "rolled", "greek", "cheddar", "uht", "pasteurised", "pasteurized",
         "yellow", "green", "fish", "cheese", "atlantic", "long", "grain", "lean", "medium", "large"];

    /// <summary>Parts most people don't mean when they type "chicken" or "beef".</summary>
    private static readonly HashSet<string> Offal =
        ["giblets", "liver", "livers", "heart", "hearts", "gizzard", "gizzards", "kidney", "kidneys", "tongue", "feet",
         "brain", "brains", "stomach", "stomachs", "neck", "necks", "lungs", "spleen", "pancreas", "tripe", "thymus", "sweetbreads", "chitterlings"];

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
