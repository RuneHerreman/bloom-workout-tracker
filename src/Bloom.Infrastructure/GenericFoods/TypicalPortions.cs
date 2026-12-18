using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// What one piece of an everyday food weighs, for foods whose source has no portion (#277). Reference data like
/// <see cref="EuropeanFoodWords"/>: matched on the words of a food's name, in every language the food is searched in.
/// A portion from here is named "≈ 1 wrap" so it reads as the estimate it is.
/// </summary>
public static class TypicalPortions
{
    /// <summary>The mark in front of an estimated portion's name.</summary>
    public const string EstimateMark = "≈ ";

    /// <summary>The portions of the first kinds of food that match the name; nothing when it matches none.</summary>
    public static IReadOnlyList<FoodCandidatePortion> For(string name)
    {
        // A product named in Dutch, French or German ("Radijzen", "Tranches de jambon") is matched by its USDA words.
        var words = FoodIdentity.Words(name).Concat(FoodIdentity.Words(EuropeanFoodWords.ToUsda(name))).Select(Singular).ToHashSet();
        var found = new List<FoodCandidatePortion>();
        foreach (var kind in Kinds)
        {
            if (!kind.Words.All(words.Contains) || kind.Without.Any(words.Contains)) continue;
            found.AddRange(kind.Portions.Select(p => new FoodCandidatePortion($"{EstimateMark}1 {p.Name}", p.Grams)));
            if (found.Count > 0) break;
        }
        return found;
    }

    /// <summary>Whether one piece of this food could plausibly weigh <paramref name="grams"/>: within a factor of four of the table; true when it knows nothing.</summary>
    public static bool Plausible(string name, decimal grams)
    {
        var known = For(name);
        return known.Count == 0 || known.Any(p => grams >= p.Grams / 4 && grams <= p.Grams * 4);
    }

    /// <summary>
    /// A portion's grams are for the first <see cref="Kind"/> that matches: more specific kinds ("mini cucumber") before
    /// plainer ones ("cucumber"), none for a food that is another thing made from it ("tomato soup").
    /// </summary>
    private sealed record Kind(string[] Words, (string Name, decimal Grams)[] Portions, string[]? NotWords = null)
    {
        public string[] Without => NotWords ?? [];
    }

    private static string Singular(string word) =>
        word.Length > 5 && (word.EndsWith("shes", StringComparison.Ordinal) || word.EndsWith("ches", StringComparison.Ordinal)) ? word[..^2]
        : word.Length > 4 && word.EndsWith("ies", StringComparison.Ordinal) ? word[..^3] + "y"
        : word.Length > 4 && word.EndsWith("oes", StringComparison.Ordinal) ? word[..^2]
        : word.Length > 3 && word.EndsWith('s') && !word.EndsWith("ss", StringComparison.Ordinal) ? word[..^1]
        : word;

    private static readonly string[] Made = ["soup", "sauce", "juice", "paste", "puree", "ketchup", "powder", "dried", "flour", "oil", "salad", "chips"];

    // Words are the English ones USDA and the products use, singular; EuropeanFoodWords has already turned the rest into them.
    private static readonly Kind[] Kinds =
    [
        new(["tortilla"], [("wrap", 60)]),
        new(["wrap"], [("wrap", 60)]),
        new(["pita"], [("pita", 60)]),
        new(["bread"], [("slice", 35)], ["crumb", "stick", "pudding", "crumbs"]),
        new(["toast"], [("slice", 30)]),
        new(["cheese", "slice"], [("slice", 20)]),
        new(["cheese"], [("slice", 20)], ["cottage", "spread", "cream", "sauce", "powder"]),
        new(["turkey", "breast"], [("slice", 20)]),
        new(["ham"], [("slice", 20)], ["hamburger"]),
        new(["salami"], [("slice", 8)]),
        new(["tomato", "cherry"], [("cherry tomato", 15)], Made),
        new(["tomato", "grape"], [("cherry tomato", 15)], Made),
        new(["tomato"], [("tomato", 120)], Made),
        new(["radish"], [("radish", 8)], Made),
        new(["cucumber", "mini"], [("mini cucumber", 100)], Made),
        new(["cucumber"], [("mini cucumber", 100), ("cucumber", 300)], Made),
        new(["pepper", "mini"], [("mini bell pepper", 40)], Made),
        new(["pepper", "sweet"], [("mini bell pepper", 40), ("bell pepper", 150)], Made),
        new(["egg"], [("egg", 50)], ["noodle", "nog", "roll", "substitute", "white", "yolk"]),
        new(["banana"], [("banana", 120)], Made),
        new(["apple"], [("apple", 180)], Made),
        new(["orange"], [("orange", 130)], Made),
        new(["coffee"], [("cup", 200), ("mug", 300)], ["bean", "powder", "instant"]),
        new(["tea"], [("cup", 200), ("mug", 300)], ["bag"]),
        new(["milk"], [("glass", 200)], ["chocolate", "powder", "dried"]),
        new(["yogurt"], [("pot", 125)]),
    ];
}
