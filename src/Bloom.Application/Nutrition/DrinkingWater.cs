using System.Globalization;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <summary>
/// The one "Water" for every kind of plain drinking water (still, sparkling, tap, mineral, spring, in Dutch, French,
/// German and English). Searching for water finds this instead of a list of variants; logging it adds its amount to the
/// day's water (<see cref="FoodDay.WaterMl"/>) and shows as an ordinary entry. Flavoured or sweetened water isn't plain
/// water: it keeps its calories as a normal food.
/// </summary>
public static class DrinkingWater
{
    /// <summary>The words that make a name or a query water.</summary>
    private static readonly HashSet<string> Core = new(StringComparer.Ordinal)
    {
        "water", "wasser", "eau", "spuitwater", "bruiswater", "kraanwater", "bronwater", "mineraalwater", "mineralwasser",
        "trinkwasser", "leitungswasser", "tafelwasser", "sprudelwasser", "mineralwater",
    };

    /// <summary>Words that only say which plain water it is. One word outside this set (flavoured, sugar, lemon) and it isn't plain water.</summary>
    private static readonly HashSet<string> Kind = new(StringComparer.Ordinal)
    {
        "bottled", "tap", "drinking", "generic", "still", "sparkling", "carbonated", "noncarbonated", "non", "mineral", "spring",
        "natural", "plain", "purified", "well", "municipal", "with", "without", "added", "fluoride", "bubbles", "beverages", "beverage",
        "plat", "plate", "gewoon", "bruis", "bruisend", "spuit", "mineraal", "natuurlijk", "kraan", "bron", "bronwater",
        "minerale", "gazeuse", "naturelle", "source", "robinet", "du", "de", "d", "l", "du", "eau",
        "stilles", "still", "medium", "ohne", "mit", "kohlensaure", "kohlensaeure", "sprudel", "leitungs", "trink", "tafel", "quell", "natur",
        "on", "of", "the", "and", "en", "of", "van", "und", "et", "ou", "or", "tafelwasser", "gas",
    };

    /// <summary>The "Water" result, ready to be saved into the user's foods like any generic food.</summary>
    public static FoodCandidate Candidate { get; } = new(
        Food.DrinkingWaterId, "Water", null,
        new FoodCandidateNutrients(0, 0, 0, 0, null, new Dictionary<string, decimal> { [NutrientCatalog.Water] = 100 }),
        null, FoodSource.Generic, "Bloom",
        [new FoodCandidatePortion("1 glass", 250), new FoodCandidatePortion("1 bottle", 500), new FoodCandidatePortion("1 sip", 50)]);

    /// <summary>A search text that means plain water: "water", "spuitwater", "plat water", "eau", "Wasser".</summary>
    public static bool IsQuery(string? query) => Is(query);

    /// <summary>A food name (English or the dataset's own) that is just a kind of plain drinking water.</summary>
    public static bool IsVariant(string? name) => Is(name);

    private static bool Is(string? text)
    {
        var words = Words(text);
        return words.Count > 0 && words.Any(Core.Contains) && words.All(w => Core.Contains(w) || Kind.Contains(w));
    }

    private static List<string> Words(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return [];
        var folded = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            folded.Append(char.IsLetter(c) ? char.ToLowerInvariant(c) : ' ');
        }
        return folded.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
    }
}
