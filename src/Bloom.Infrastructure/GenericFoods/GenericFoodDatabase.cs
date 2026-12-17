using System.Collections.Concurrent;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Infrastructure.Persistence;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Generic whole foods ("Bananas, raw") from the local table the import fills. Never calls out, so it's always up;
/// an empty table (import not run) just finds nothing. Has no barcodes.
/// </summary>
public sealed class GenericFoodDatabase(DomainDbContext context) : IFoodDatabase
{
    /// <summary>How many rows matching every word are ranked; the shortest names, since those are the plain foods.</summary>
    private const int Pool = 300;

    /// <summary>The <see cref="Rank"/> match from which a word typed isn't a word of the name, or the start of one.</summary>
    private const int InsideAnotherWord = 2;

    public async Task<FoodSearchResult> Search(string query, int limit, CancellationToken ct = default)
    {
        query = EuropeanFoodWords.ToUsda(query);
        var words = Words(query);
        if (words.Count == 0 || limit <= 0) return new FoodSearchResult([]);

        var q = context.GenericFoods.AsNoTracking();
        foreach (var word in words)
        {
            var pattern = $"%{word.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            q = q.Where(f => EF.Functions.ILike(f.Name, pattern, "\\"));
        }
        var pool = await q.OrderBy(f => f.Name.Length).ThenBy(f => f.Name).Take(Pool).ToListAsync(ct);
        if (pool.Count == 0) return new FoodSearchResult(await Fuzzy(query, limit, ct), Guessed: true);

        // A word inside another is another food: "kip" isn't skipjack.
        var ranked = pool
            .Select(f => (Food: f, Rank: Rank(f.Name, words)))
            .Where(x => x.Rank.Match < InsideAnotherWord)
            .OrderBy(x => x.Rank)
            .ThenBy(x => x.Food.Name.Length)
            .ThenBy(x => x.Food.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Food.Kcal is null)
            .ThenBy(x => x.Food.Id, StringComparer.Ordinal)
            .DistinctBy(x => FoodIdentity.Of(x.Food.Name).Core)   // USDA's two datasets share some names
            .Take(limit)
            .Select(x => ToCandidate(x.Food))
            .ToList();
        return new FoodSearchResult(ranked);
    }

    /// <summary>
    /// Nothing matched as typed: forgive typos ("chiken brest", "brocoli"), closest first, then ranked like the words
    /// that were probably meant (<see cref="Rank"/>), shorter names first. The names are kept in memory per database, read again when the table's size changes (an import).
    /// </summary>
    private async Task<List<FoodCandidate>> Fuzzy(string query, int limit, CancellationToken ct)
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
        if (ids.Count == 0) return [];
        var foods = await context.GenericFoods.AsNoTracking().Where(f => ids.Contains(f.Id)).ToListAsync(ct);
        return ids.Select(id => ToCandidate(foods.First(f => f.Id == id))).ToList();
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

    public static FoodCandidate ToCandidate(GenericFood f) => new(
        f.Id,
        f.Name.Length <= Food.MaxNameLength ? f.Name : f.Name[..(Food.MaxNameLength - 1)].TrimEnd() + "…",
        Brand: null,
        new FoodCandidateNutrients(f.Kcal, f.ProteinG, f.CarbsG, f.FatG, f.FibreG, f.Other),
        ServingGrams: null,
        FoodSource.Generic,
        f.Dataset,
        f.Portions
            .Where(p => p.Grams is > 0 and <= ServingSize.MaxGrams && p.Name.Length is > 0 and <= ServingSize.MaxNameLength)
            .DistinctBy(p => p.Name)
            .Take(Food.MaxServings)
            .Select(p => new FoodCandidatePortion(p.Name, p.Grams))
            .ToList());
}
