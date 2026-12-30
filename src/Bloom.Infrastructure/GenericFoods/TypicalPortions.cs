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
        // What comes with it or is left out of it isn't it: "Pasta egg-free, with boiled ham" is no slice of ham.
        name = TheFoodItself(name);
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

    private static string TheFoodItself(string name)
    {
        var end = Asides.Select(a => name.IndexOf(a, StringComparison.OrdinalIgnoreCase)).Where(i => i > 0).DefaultIfEmpty(name.Length).Min();
        return name[..end];
    }

    private static readonly string[] Asides = [" with ", " without ", " (", " from ", " met ", " avec ", " mit "];

    /// <summary>
    /// What someone usually has of the food when no amount is written, by the words asked for and not by whatever else is in
    /// its name. Without a row here: null when the food has portions of its own (<paramref name="known"/>), else a guess from how
    /// dense it is, because nobody has 100 g of oil.
    /// </summary>
    public static FoodCandidatePortion? Serving(IReadOnlyCollection<string> words, decimal? kcalPer100G, bool known)
    {
        var asked = words.Select(Singular).ToHashSet();
        foreach (var (grams, foods) in Servings)
            if (foods.Any(f => f.Split(' ').All(asked.Contains))) return new($"{EstimateMark}1 serving", grams);
        if (known) return null;
        return kcalPer100G switch
        {
            >= 700 => new($"{EstimateMark}1 serving", 10),
            >= 450 => new($"{EstimateMark}1 serving", 25),
            >= 350 => new($"{EstimateMark}1 serving", 40),
            _ => null,
        };
    }

    // Two words before the one they're made of: peanut butter isn't spread like butter, chocolate milk is drunk.
    private static readonly (decimal Grams, string[] Foods)[] Servings =
    [
        (20, ["peanut butter", "hazelnut spread", "chocolate spread"]),
        (15, ["chocolate sprinkle"]),
        (200, ["chocolate milk", "almond milk", "soymilk", "juice", "mashed potato"]),
        (100, ["ice cream"]),
        (150, ["cottage cheese", "quark", "potato fried", "zucchini", "courgette"]),
        (35, ["bread"]),
        (10, ["margarine", "vinegar", "cream cheese", "parmesan", "butter", "oil", "mustard", "seed", "flaxseed"]),
        (15, ["mayonnaise", "ketchup", "honey", "bacon"]),
        (30, ["protein powder", "whey", "ham", "olive", "mozzarella", "feta", "cheddar", "chip", "cheese", "cream", "cornflake", "cereal"]),
        (250, ["soup"]),
        (300, ["lasagna"]),
        (20, ["jam", "popcorn", "salami"]),
        (5, ["sugar", "garlic", "ginger"]),
        (2, ["salt", "pepper black", "cinnamon"]),
        (40, ["whisky", "gin", "rum", "vodka"]),
        (30, ["raisin", "date"]),
        (25, ["almond", "walnut", "cashew", "peanut", "pistachio", "hazelnut", "nut", "chocolate", "cookie"]),
        (200, ["milk", "buttermilk", "tea", "coffee", "water", "pasta", "spaghetti", "macaroni", "noodle", "sweet potato", "potato"]),
        (330, ["beer", "cola"]),
        (150, ["wine", "lentil", "chickpea", "bean", "pea", "broccoli", "cauliflower", "eggplant", "leek", "asparagus", "endive", "spinach"]),
        (180, ["rice", "couscous", "quinoa", "bulgur", "polenta"]),
        (125, ["lamb", "veal", "duck", "rabbit", "lobster", "mackerel", "herring", "trout", "chicken", "turkey", "beef", "pork", "steak", "salmon", "tuna", "cod", "shrimp", "pudding"]),
        (100, ["mushroom"]),
        (75, ["kiwifruit", "kiwi", "tangerine", "clementine", "mandarin"]),
        (50, ["lettuce"]),
        (120, ["omelette", "omelet"]),
        (40, ["hummus", "muesli", "granola", "oat"]),
        (50, ["pancake"]),
    ];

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
        new(["pepper", "sweet"], [("bell pepper", 150), ("mini bell pepper", 40)], Made),
        new(["egg"], [("egg", 50)], ["noodle", "pasta", "nog", "roll", "substitute", "white", "yolk"]),
        new(["banana"], [("banana", 120)], Made),
        new(["apple"], [("apple", 180)], Made),
        new(["orange"], [("orange", 130)], Made),
        new(["coffee"], [("cup", 200), ("mug", 300)], ["bean", "powder", "instant"]),
        new(["tea"], [("cup", 200), ("mug", 300)], ["bag"]),
        new(["milk"], [("glass", 200)], ["chocolate", "powder", "dried"]),
        new(["yogurt"], [("pot", 125)]),
    ];
}
