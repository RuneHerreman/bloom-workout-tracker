using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Spots typos in crowdsourced labels: the calories have to fit the macros they come from. Only clear contradictions
/// count. Sweeteners (carbs with few calories), fibre and alcohol make odd but right labels.
/// </summary>
public static class LabelCheck
{
    private const decimal KilojoulesPerKcal = 4.184m;
    private const decimal MaxKcal = 900;
    /// <summary>Macros together, a little over 100 g for label rounding (as <c>Nutrients.IsPlausiblePer100G</c>).</summary>
    private const decimal MaxMacros = 105;
    /// <summary>How far calories may be off: rounding, organic acids and the like.</summary>
    private const decimal Slack = 30;
    private const decimal SlackShare = 0.25m;

    /// <summary>Whether the values can't all be right. Missing values aren't wrong, just missing.</summary>
    public static bool Contradicts(FoodCandidateNutrients n)
    {
        if (n is not { Kcal: { } kcal, ProteinG: { } protein, CarbsG: { } carbs, FatG: { } fat }) return false;
        if (kcal > MaxKcal || protein + carbs + fat > MaxMacros) return true;

        // At least: carbs can be sweeteners without calories, unless they're known to be sugars.
        var least = 4 * protein + 4 * Math.Min(Other(n, "sugars") ?? 0, carbs) + 9 * fat;
        if (kcal < least - Math.Max(Slack, least * SlackShare)) return true;

        var most = Estimate(n, protein, carbs, fat);
        return kcal > most + Math.Max(Slack, most * SlackShare) && !MaybeAlcohol(n);
    }

    /// <summary>
    /// The values with the calories put right when they were clearly typed in kilojoules: far too high as they are, and
    /// just what the macros add up to once converted. Otherwise as they were: which number is the typo is anyone's guess.
    /// </summary>
    public static FoodCandidateNutrients Corrected(FoodCandidateNutrients n)
    {
        if (n is not { Kcal: { } kcal, ProteinG: { } protein, CarbsG: { } carbs, FatG: { } fat }
            || protein + carbs + fat > MaxMacros || !Contradicts(n) || MaybeAlcohol(n)) return n;
        var converted = kcal / KilojoulesPerKcal;
        var estimate = Estimate(n, protein, carbs, fat);
        return Math.Abs(converted - estimate) <= estimate * 0.1m ? n with { Kcal = Math.Round(converted, 1) } : n;
    }

    /// <summary>
    /// Whether a food is worth listing in a search: it has a name, calories and all three macros, and they can be true.
    /// Crowdsourced products are judged on their label too; the curated datasets only on being complete.
    /// </summary>
    public static bool Usable(FoodCandidate food) =>
        food.Name.Count(char.IsLetter) >= 2
        && food.Per100G is { Kcal: { } kcal, ProteinG: { } protein, CarbsG: { } carbs, FatG: { } fat }
        && kcal <= MaxKcal && protein + carbs + fat <= MaxMacros
        && (food.Source != FoodSource.OpenFoodFacts || (!Contradicts(food.Per100G) && !LooksEmpty(food)));

    /// <summary>
    /// Zeros typed because a field had to be filled in. Only drinks, sweeteners and seasoning really have no macros
    /// (alcohol and plain water too), so another product without any is one nobody entered the values of.
    /// </summary>
    private static bool LooksEmpty(FoodCandidate food) =>
        food.Per100G is { ProteinG: 0, CarbsG: 0, FatG: 0 } n && (n.FibreG ?? 0) == 0 && (Other(n, "alcohol") ?? 0) == 0
        && !FoodIdentity.Words($"{food.Name} {food.Brand}").Any(w => WithoutMacros.Any(m => m.Length < 5 ? w == m : w.Contains(m, StringComparison.Ordinal)));

    /// <summary>Words (accents off) of products that can really have no protein, carbs or fat; short ones only as a whole word.</summary>
    private static readonly string[] WithoutMacros =
    [
        "water", "wasser", "eau", "eaux", "aqua", "spa", "evian", "zero", "light", "diet", "sans", "suikervrij", "sugarfree", "cola", "coke", "soda",
        "limonade", "lemonade", "drink", "boisson", "getrank", "tea", "thee", "the", "tee", "infusion", "coffee", "koffie", "cafe", "kaffee",
        "espresso", "salt", "zout", "sel", "salz", "vinegar", "azijn", "vinaigre", "essig", "stevia", "sweetener", "zoetstof", "zoetjes",
        "edulcorant", "sussstoff", "erythritol", "sucralose", "gin", "rum", "wine", "wijn", "vin", "wein", "beer", "bier", "biere", "vodka",
        "wodka", "whisky", "whiskey", "jenever", "cognac", "tequila", "bouillon", "gum", "creatine", "electrolyte",
    ];

    private static decimal Estimate(FoodCandidateNutrients n, decimal protein, decimal carbs, decimal fat) =>
        4 * protein + 4 * carbs + 9 * fat + 2 * (n.FibreG ?? 0) + 7 * (Other(n, "alcohol") ?? 0);

    /// <summary>A drink whose missing calories could be alcohol nobody entered: wine, spirits, liqueur.</summary>
    private static bool MaybeAlcohol(FoodCandidateNutrients n) =>
        Other(n, "alcohol") is null && n is { Kcal: <= 350, ProteinG: < 1, FatG: < 1, CarbsG: < 40 };

    private static decimal? Other(FoodCandidateNutrients n, string key) =>
        n.Other is not null && n.Other.TryGetValue(key, out var v) ? v : null;
}
