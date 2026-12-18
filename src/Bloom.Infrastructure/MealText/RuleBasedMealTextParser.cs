using System.Globalization;
using System.Text.RegularExpressions;
using Bloom.Application.Contracts.Ports;

namespace Bloom.Infrastructure.MealText;

/// <summary>
/// Splits on commas, "+" and "and"/"with", and reads amounts written the English or European way ("1,5 l", "1.000 g",
/// Dutch and French units). Runs here; nothing is sent anywhere.
/// </summary>
public sealed partial class RuleBasedMealTextParser : IMealTextParser
{
    private static readonly Dictionary<string, decimal> Words = new()
    {
        ["a"] = 1,
        ["an"] = 1,
        ["one"] = 1,
        ["two"] = 2,
        ["three"] = 3,
        ["four"] = 4,
        ["five"] = 5,
        ["six"] = 6,
        ["seven"] = 7,
        ["eight"] = 8,
        ["nine"] = 9,
        ["ten"] = 10,
        ["half"] = 0.5m,
        ["een"] = 1,
        ["twee"] = 2,
        ["drie"] = 3,
        ["vier"] = 4,
        ["vijf"] = 5,
        ["halve"] = 0.5m,
        ["un"] = 1,
        ["une"] = 1,
        ["deux"] = 2,
        ["trois"] = 3,
        ["quatre"] = 4,
        ["cinq"] = 5,
        ["demi"] = 0.5m,
        // Dutch, French and German numbers up to ten, and "one and a half".
        ["zes"] = 6,
        ["zeven"] = 7,
        ["acht"] = 8,
        ["negen"] = 9,
        ["tien"] = 10,
        ["anderhalf"] = 1.5m,
        ["anderhalve"] = 1.5m,
        ["sept"] = 7,
        ["huit"] = 8,
        ["neuf"] = 9,
        ["dix"] = 10,
        ["ein"] = 1,
        ["eine"] = 1,
        ["zwei"] = 2,
        ["drei"] = 3,
        ["fünf"] = 5,
        ["funf"] = 5,
        ["sechs"] = 6,
        ["sieben"] = 7,
        ["neun"] = 9,
        ["zehn"] = 10,
        ["halbe"] = 0.5m,
    };

    /// <summary>Unit words and what they're called here; kg and l are turned into g and ml.</summary>
    private static readonly Dictionary<string, (string Unit, decimal Factor)> Units = new()
    {
        ["g"] = ("g", 1),
        ["gr"] = ("g", 1),
        ["gram"] = ("g", 1),
        ["grams"] = ("g", 1),
        ["kg"] = ("g", 1000),
        ["ml"] = ("ml", 1),
        ["l"] = ("ml", 1000),
        ["liter"] = ("ml", 1000),
        ["litre"] = ("ml", 1000),
        ["cl"] = ("ml", 10),
        ["dl"] = ("ml", 100),
        ["slice"] = ("slice", 1),
        ["slices"] = ("slice", 1),
        ["cup"] = ("cup", 1),
        ["cups"] = ("cup", 1),
        ["glass"] = ("glass", 1),
        ["glasses"] = ("glass", 1),
        ["bowl"] = ("bowl", 1),
        ["bowls"] = ("bowl", 1),
        ["piece"] = ("piece", 1),
        ["pieces"] = ("piece", 1),
        ["scoop"] = ("scoop", 1),
        ["scoops"] = ("scoop", 1),
        ["serving"] = ("serving", 1),
        ["servings"] = ("serving", 1),
        ["tbsp"] = ("tbsp", 1),
        ["tsp"] = ("tsp", 1),
        // Dutch and French, as the English words the portions are named with.
        ["sneetje"] = ("slice", 1),
        ["sneetjes"] = ("slice", 1),
        ["snede"] = ("slice", 1),
        ["sneden"] = ("slice", 1),
        ["tranche"] = ("slice", 1),
        ["tranches"] = ("slice", 1),
        ["kopje"] = ("cup", 1),
        ["kopjes"] = ("cup", 1),
        ["tasse"] = ("cup", 1),
        ["tasses"] = ("cup", 1),
        ["glas"] = ("glass", 1),
        ["glazen"] = ("glass", 1),
        ["verre"] = ("glass", 1),
        ["verres"] = ("glass", 1),
        ["kom"] = ("bowl", 1),
        ["kommen"] = ("bowl", 1),
        ["bol"] = ("bowl", 1),
        ["stuk"] = ("piece", 1),
        ["stuks"] = ("piece", 1),
        ["eetlepel"] = ("tbsp", 1),
        ["eetlepels"] = ("tbsp", 1),
        ["el"] = ("tbsp", 1),
        ["theelepel"] = ("tsp", 1),
        ["theelepels"] = ("tsp", 1),
        ["tl"] = ("tsp", 1),
        ["lepel"] = ("tbsp", 1),
        ["lepels"] = ("tbsp", 1),
        ["plak"] = ("slice", 1),
        ["plakje"] = ("slice", 1),
        ["plakjes"] = ("slice", 1),
        ["plakken"] = ("slice", 1),
        ["stukje"] = ("piece", 1),
        ["stukjes"] = ("piece", 1),
        ["handvol"] = ("handful", 1),
        ["poignée"] = ("handful", 1),
        ["poignee"] = ("handful", 1),
        ["handful"] = ("handful", 1),
        ["handvoll"] = ("handful", 1),
        ["bakje"] = ("pack", 1),
        ["bakjes"] = ("pack", 1),
        ["potje"] = ("pack", 1),
        ["potjes"] = ("pack", 1),
        ["pak"] = ("pack", 1),
        ["pakje"] = ("pack", 1),
        ["blik"] = ("can", 1),
        ["blikje"] = ("can", 1),
        ["boîte"] = ("can", 1),
    };

    [GeneratedRegex(@"(?<!\d),|,(?!\d)|[;+\n]|\b(?:and|with|en|met|et|avec|und|mit)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Separators();

    /// <summary>The separators that join two foods into one dish ("coffee with milk"), not a list ("coffee and milk").</summary>
    private static readonly HashSet<string> Joiners = ["with", "met", "avec", "mit"];

    /// <summary>Words that say how big one is, and what they come to: "mini paprika" is a small one.</summary>
    private static readonly Dictionary<string, string> Sizes = new()
    {
        ["mini"] = "small",
        ["small"] = "small",
        ["klein"] = "small",
        ["kleine"] = "small",
        ["petit"] = "small",
        ["petite"] = "small",
        ["petits"] = "small",
        ["petites"] = "small",
        ["kleiner"] = "small",
        ["large"] = "large",
        ["big"] = "large",
        ["groot"] = "large",
        ["grote"] = "large",
        ["grand"] = "large",
        ["grande"] = "large",
        ["gross"] = "large",
        ["grosse"] = "large",
        ["groß"] = "large",
        ["große"] = "large",
    };

    /// <summary>A leading number ("2", "1.5", "1/2"), possibly glued to its unit ("150g").</summary>
    [GeneratedRegex(@"^(?<n>\d+/\d+|\d+([.,]\d+)?)\s*(x\s+)?")]
    private static partial Regex Number();

    [GeneratedRegex(@"^\d{1,3}[.,]000$|^\d{1,3}\.\d{3}$")]
    private static partial Regex Thousands();

    public IReadOnlyList<MealTextPart> Parse(string text)
    {
        // Each part with the word that came before it, to see which are joined by "with".
        var pieces = new List<(string Text, string? After)>();
        var start = 0;
        foreach (Match m in Separators().Matches(text))
        {
            pieces.Add((text[start..m.Index], Joiners.Contains(m.Value.ToLowerInvariant()) ? m.Value : null));
            start = m.Index + m.Length;
        }
        pieces.Add((text[start..], null));

        var parts = new List<MealTextPart>();
        for (var i = 0; i < pieces.Count; i++)
        {
            var written = pieces[i].Text.Trim(' ', '.', '!');
            if (written.Length == 0) continue;
            var part = Read(written);
            var next = i + 1 < pieces.Count ? pieces[i + 1].Text.Trim(' ', '.', '!') : "";
            if (pieces[i].After is { } joiner && next.Length > 0 && Read(next) is { Quantity: null } second && part.Name.Length > 0 && second.Name.Length > 0)
                part = part with { With = $"{part.Name} {second.Name}", WithText = $"{written} {joiner} {next}" };
            parts.Add(part);
        }
        return parts;
    }

    private static MealTextPart Read(string part)
    {
        var rest = part.ToLowerInvariant();
        decimal? quantity = null;
        var digits = "";
        if (Number().Match(rest) is { Success: true } number)
        {
            digits = number.Groups["n"].Value;
            var written = digits.Replace(',', '.').Split('/');
            var value = decimal.Parse(written[0], CultureInfo.InvariantCulture);
            if (written.Length == 2 && decimal.Parse(written[1], CultureInfo.InvariantCulture) is > 0 and var under) value /= under;
            quantity = value;
            rest = rest[number.Length..];
        }

        var words = rest.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (quantity is null && words.Count > 1 && Words.TryGetValue(words[0], out var spoken))
        {
            quantity = spoken;
            words.RemoveAt(0);
            // "half a banana", "a half cup".
            if (words.Count > 1 && words[0] is "a" or "an") words.RemoveAt(0);
            else if (words.Count > 1 && words[0] == "half") { quantity *= 0.5m; words.RemoveAt(0); }
        }

        string? unit = null;
        if (words.Count > 1 && Units.TryGetValue(words[0], out var known))
        {
            unit = known.Unit;
            // "1.000 g" is a thousand: nobody weighs to a thousandth of a gram or millilitre.
            if (words[0] is "g" or "gr" or "gram" or "grams" or "ml" && Thousands().IsMatch(digits)) quantity *= 1000;
            quantity = (quantity ?? 1) * known.Factor;
            words.RemoveAt(0);
        }
        if (words.Count > 1 && words[0] is "of" or "van" or "de") words.RemoveAt(0);
        string? size = null;
        if (words.Count > 1 && Sizes.TryGetValue(words[0], out var big))
        {
            size = big;
            words.RemoveAt(0);
        }
        if (words.Count > 0 && words[0].Length > 2 && words[0].StartsWith("d'", StringComparison.Ordinal)) words[0] = words[0][2..];

        return new MealTextPart(part, string.Join(' ', words), quantity is > 0 ? quantity : null, unit, size);
    }
}
