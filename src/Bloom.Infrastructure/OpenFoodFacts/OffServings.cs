using System.Globalization;
using System.Text.RegularExpressions;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Infrastructure.GenericFoods;

namespace Bloom.Infrastructure.OpenFoodFacts;

/// <summary>
/// The portion of an Open Food Facts product, read from what its label says (#277): <c>serving_size</c> ("1 wrap (62 g)",
/// "2 tranches (40 g)", "30 g") and the pack's <c>quantity</c> ("6 x 62 g", "370 g / 6 wraps"). The crowd-entered
/// <c>serving_quantity</c> is only believed when it makes sense: not a copy of "per 100 g", not bigger than the pack, not
/// far off what such a food weighs.
/// </summary>
public static partial class OffServings
{
    /// <summary>The name of a portion that is a bare weight; never shown alone, always with its grams.</summary>
    public const string Serving = "1 serving";
    public const string Piece = "1 piece";

    /// <summary>A number, then maybe a word, then grams: "1 wrap (62 g)", "2 tranches 40g", "62 g".</summary>
    [GeneratedRegex(@"^\s*(?:(?<n>\d+(?:[.,]\d+)?)(?![\d.,])\s*(?<w>[\p{L}][\p{L}' .-]*?)?\s*)?[(\[]?\s*(?<![\d.,])(?<g>\d+(?:[.,]\d+)?)\s*(?<u>g|gr|gram|grams|ml)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Labelled();

    /// <summary>"6 x 62 g", "6x62g", "6 × 62 g".</summary>
    [GeneratedRegex(@"^\s*(?<n>\d+)\s*[x×*]\s*(?<g>\d+(?:[.,]\d+)?)\s*(?<u>g|gr|ml|cl)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Multipack();

    /// <summary>"370 g / 6 wraps", "370 g (6 wraps)", "370g, 6 slices".</summary>
    [GeneratedRegex(@"^\s*(?<g>\d+(?:[.,]\d+)?)\s*(?<u>g|gr|kg|ml|cl|l)\b[^0-9]{0,4}(?<n>\d+)\s*(?<w>[\p{L}][\p{L}' -]*)", RegexOptions.IgnoreCase)]
    private static partial Regex PackWithCount();

    [GeneratedRegex(@"^\s*(?<g>\d+(?:[.,]\d+)?)\s*(?<u>g|gr|kg|ml|cl|l)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PackWeight();

    /// <summary>The portions the label gives (one, or none) and the one to trust from <c>serving_quantity</c>.</summary>
    public static IReadOnlyList<FoodCandidatePortion> Read(string name, string? servingSize, decimal? servingQuantity, string? quantity, decimal? productQuantity)
    {
        var pack = productQuantity is > 0 ? productQuantity : PackGrams(quantity);
        var portions = new List<FoodCandidatePortion>();

        if (FromServingSize(servingSize, pack) is { } labelled) portions.Add(labelled);
        else if (FromQuantity(quantity) is { } piece) portions.Add(piece);
        else if (servingQuantity is > 0 && Believable(name, servingQuantity.Value, servingSize, pack))
            portions.Add(new FoodCandidatePortion(Serving, Math.Round(servingQuantity.Value, 1)));

        // Nothing from the product: what such a food usually weighs, marked as an estimate.
        if (portions.Count == 0) portions.AddRange(TypicalPortions.For(name));
        return portions;
    }

    private static FoodCandidatePortion? FromServingSize(string? text, decimal? pack)
    {
        if (string.IsNullOrWhiteSpace(text) || Labelled().Match(text) is not { Success: true } m) return null;
        var grams = Number(m.Groups["g"].Value);
        if (grams <= 0 || (pack is > 0 && grams > pack)) return null;
        var count = m.Groups["n"].Success ? Number(m.Groups["n"].Value) : 1;
        var word = m.Groups["w"].Success ? Clean(m.Groups["w"].Value) : "";
        if (word.Length == 0 || count <= 0 || IsUnit(word)) return new FoodCandidatePortion(Serving, Math.Round(grams, 1));
        var one = Math.Round(grams / count, 1);
        return one > 0 ? new FoodCandidatePortion($"1 {(count > 1 ? Singular(word) : word)}", one) : null;
    }

    private static FoodCandidatePortion? FromQuantity(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        if (Multipack().Match(text) is { Success: true } multi && Number(multi.Groups["n"].Value) > 1)
        {
            var each = ToGrams(Number(multi.Groups["g"].Value), multi.Groups["u"].Value);
            return each > 0 ? new FoodCandidatePortion(Piece, Math.Round(each, 1)) : null;
        }
        if (PackWithCount().Match(text) is { Success: true } pack && Number(pack.Groups["n"].Value) is > 1 and var count)
        {
            var total = ToGrams(Number(pack.Groups["g"].Value), pack.Groups["u"].Value);
            var word = Singular(Clean(pack.Groups["w"].Value));
            var one = Math.Round(total / count, 1);
            return one > 0 ? new FoodCandidatePortion($"1 {(word.Length > 0 && !IsUnit(word) ? word : "piece")}", one) : null;
        }
        return null;
    }

    private static decimal? PackGrams(string? quantity) =>
        !string.IsNullOrWhiteSpace(quantity) && PackWeight().Match(quantity) is { Success: true } m
            ? ToGrams(Number(m.Groups["g"].Value), m.Groups["u"].Value)
            : null;

    /// <summary>A crowd-entered serving: not 100 g without any serving text, not more than the pack, not far from what it usually weighs.</summary>
    private static bool Believable(string name, decimal grams, string? servingSize, decimal? pack) =>
        grams <= Bloom.Domain.Nutrition.ValueObjects.ServingSize.MaxGrams
        && !(grams == 100 && string.IsNullOrWhiteSpace(servingSize))
        && !(pack is > 0 && grams > pack)
        && TypicalPortions.Plausible(name, grams);

    private static decimal Number(string text) => decimal.Parse(text.Replace(',', '.'), CultureInfo.InvariantCulture);

    private static decimal ToGrams(decimal value, string unit) => unit.ToLowerInvariant() switch
    {
        "kg" or "l" => value * 1000,
        "cl" => value * 10,
        _ => value,
    };

    private static bool IsUnit(string word) => word.ToLowerInvariant() is "g" or "gr" or "gram" or "grams" or "ml" or "portion" or "serving" or "portie" or "porties";

    private static string Clean(string word) => word.Trim(' ', '.', '-', ',', '(', ')', '/');

    /// <summary>Plurals of the words labels count in, where taking off the s isn't enough (Dutch -en, German -n and umlauts).</summary>
    private static readonly Dictionary<string, string> Plurals = new()
    {
        ["boterhammen"] = "boterham",
        ["plakken"] = "plak",
        ["sneden"] = "snede",
        ["stukken"] = "stuk",
        ["porties"] = "portie",
        ["scheiben"] = "scheibe",
        ["stücke"] = "stück",
        ["stucke"] = "stuck",
        ["portionen"] = "portion",
        ["riegel"] = "riegel",
        ["brötchen"] = "brötchen",
        ["tranchen"] = "tranche",
        ["œufs"] = "œuf",
        ["oeufs"] = "oeuf",
        ["eieren"] = "ei",
        ["eier"] = "ei",
        ["sandwiches"] = "sandwich",
        ["wraps"] = "wrap",
    };

    private static string Singular(string word)
    {
        var w = word.ToLowerInvariant();
        if (Plurals.TryGetValue(w, out var known)) return known;
        return w.EndsWith("wiches", StringComparison.Ordinal) ? w[..^2]
            : w.Length > 3 && w.EndsWith('s') && !w.EndsWith("ss", StringComparison.Ordinal) ? w[..^1]
            : w;
    }
}
