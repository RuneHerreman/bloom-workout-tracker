using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Which records of a food database are the same food, whatever calories each of them states: the same name (word order,
/// capitals, accents, the brand and a pack size at the end don't matter) from the same brand.
/// </summary>
public sealed partial record FoodIdentity
{
    /// <summary>The name's words without brand and pack size, sorted: "Yoplait Skyr nature 450 g" is "nature skyr".</summary>
    public string Core { get; }

    /// <summary>The brands; empty when there are none or the name is all they say ("Nutella" by Nutella).</summary>
    public IReadOnlySet<string> Brands { get; }

    private readonly HashSet<string> _allBrands;

    private FoodIdentity(string core, HashSet<string> allBrands, HashSet<string> brands)
    {
        Core = core;
        _allBrands = allBrands;
        Brands = brands;
    }

    public static FoodIdentity Of(string name, params IEnumerable<string?> brands)
    {
        var words = Words(PackSize().Replace(name, ""));
        var brandWords = brands.Select(Words).Where(b => b.Count > 0).ToList();
        var rest = words;
        foreach (var brand in brandWords.Where(b => b.All(words.Contains)))
            rest = rest.Where(w => !brand.Contains(w)).ToList();
        if (rest.Count == 0) rest = words;
        var core = string.Join(' ', rest.Order(StringComparer.Ordinal));
        var naming = brandWords.Where(b => !words.All(b.Contains));
        return new FoodIdentity(core, Join(brandWords), Join(naming));
    }

    private static HashSet<string> Join(IEnumerable<List<string>> brands) =>
        brands.Select(b => string.Join(' ', b)).ToHashSet(StringComparer.Ordinal);

    /// <summary>
    /// Whether listing this food makes the other one superfluous: the same name, and a shared brand or an other without
    /// one. Not the other way around: "Volle melk" without a brand doesn't stand in for Delhaize's and Campina's.
    /// </summary>
    public bool Covers(FoodIdentity other) =>
        Core.Length > 0 && Core == other.Core && (other.Brands.Count == 0 || _allBrands.Overlaps(other._allBrands));

    /// <summary>Lower case runs of letters and digits, accents removed ("Côte d'Or" is cote, d, or).</summary>
    public static List<string> Words(string? text)
    {
        var words = new List<string>();
        if (string.IsNullOrEmpty(text)) return words;
        var word = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD).ToLowerInvariant().Append(' '))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsLetterOrDigit(c)) { word.Append(c); continue; }
            if (word.Length == 0) continue;
            words.Add(word.ToString());
            word.Clear();
        }
        return words;
    }

    /// <summary>A pack size ending the name: "Nutella 400g", "Cola (6 x 33 cl)". Elsewhere it says something: "20g protein bar".</summary>
    [GeneratedRegex(@"(?<=\S)[\s,(\-]+(\d+\s*x\s*)?\d+([.,]\d+)?\s*(kg|g|gr|mg|l|ml|cl|dl)\s*\)?\s*$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PackSize();
}
