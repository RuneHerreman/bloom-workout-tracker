using System.Globalization;
using System.Text;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>A NEVO food's names: as shown, and every way it's called (<see cref="GenericFood.Synonyms"/>).</summary>
public sealed record DutchFood(string Id, string Name, IReadOnlyList<string> Names);

/// <summary>How well a NEVO food is what was typed in Dutch, best (lowest) first.</summary>
/// <param name="Partial">1 when the last word is only the start of one ("kipfil").</param>
/// <param name="Extra">Words in the name nobody typed, except how plain foods are described ("rauw", "met schil").</param>
/// <param name="State">0 as it's eaten, more when it still has to be cooked.</param>
/// <param name="NotAverage">0 for the average of what the Dutch eat of it.</param>
public readonly record struct DutchRank(int Partial, int Extra, int State, int NotAverage, int Length) : IComparable<DutchRank>
{
    /// <summary>Exactly the food typed, not a kind of it or a word still being typed.</summary>
    public bool Plain => (Partial, Extra) == (0, 0);

    public int CompareTo(DutchRank other) =>
        (Partial, Extra, State, NotAverage, Length).CompareTo((other.Partial, other.Extra, other.State, other.NotAverage, other.Length));
    public static bool operator <(DutchRank a, DutchRank b) => a.CompareTo(b) < 0;
    public static bool operator >(DutchRank a, DutchRank b) => a.CompareTo(b) > 0;
    public static bool operator <=(DutchRank a, DutchRank b) => a.CompareTo(b) <= 0;
    public static bool operator >=(DutchRank a, DutchRank b) => a.CompareTo(b) >= 0;
}

/// <summary>Matches Dutch words with NEVO's names, singular and plural alike ("bananen" is "Banaan").</summary>
public static class DutchNames
{
    /// <summary>A name with more words nobody asked for is another food than the one meant ("Rijst met kip en kerrie" for "rijst"); one more is a kind of it.</summary>
    public const int MaxExtra = 1;

    private const int MinTyped = 3;

    /// <summary>The best rank over a food's names; null when it isn't the food typed.</summary>
    public static DutchRank? Rank(DutchFood food, string typed, bool eatenCooked)
    {
        var asked = Words(typed);
        if (asked.Count == 0) return null;
        DutchRank? best = null;
        foreach (var name in food.Names)
            if (Rank(name, food.Name, asked, eatenCooked) is { } rank && (best is null || rank < best)) best = rank;
        return best;
    }

    private static DutchRank? Rank(string name, string shown, List<string> asked, bool eatenCooked)
    {
        var words = Words(name);
        var stems = words.Select(Stem).ToList();
        var matched = new HashSet<int>();
        var partial = 0;
        for (var i = 0; i < asked.Count; i++)
        {
            var at = stems.IndexOf(Stem(asked[i]));
            if (at < 0 && i == asked.Count - 1 && asked[i].Length >= MinTyped)
            {
                at = words.FindIndex(w => w.StartsWith(asked[i], StringComparison.Ordinal));
                if (at >= 0) partial = 1;
            }
            if (at < 0) return null;
            matched.Add(at);
        }
        if (!matched.Contains(0)) return null;   // the food leads its name
        var cheese = asked.Contains("kaas");   // "kaas" is Gouda 48+; the leaner ones are asked for
        var rawMilk = asked.Contains("melk") && stems.Contains("rauw") ? 1 : 0;   // nobody means it straight from the cow
        var extra = rawMilk + stems.Where((s, i) => !matched.Contains(i) && !(cheese && s == Gouda) && !(s == Dried && asked.Any(a => Stem(a) == Date)) && !Plain.Contains(s) && (!s.All(char.IsDigit) || (cheese && s != "48"))).Count();
        var states = Words(shown).Select(Stem).ToHashSet();
        var wanted = asked.Select(Stem).ToHashSet();
        var state = Raw.Any(wanted.Contains) || Cooked.Any(wanted.Contains) ? 0   // said how: only those match anyway
            : wanted.Contains(Date) ? (states.Contains(Dried) ? 0 : 1)   // the ones in a packet are dried
            : Unprepared.Any(states.Contains) ? 2
            : eatenCooked && states.Contains("rauw") ? 1
            : !eatenCooked && Cooked.Any(states.Contains) && !states.Contains("bereid") ? 1 : 0;
        return new DutchRank(partial, extra, state, states.Contains(Average) ? 0 : 1, name.Length);
    }

    /// <summary>Lower-case words without accents, digits kept.</summary>
    public static List<string> Words(string text)
    {
        var plain = new StringBuilder(text.Length);
        foreach (var c in text.ToLowerInvariant().Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) plain.Append(char.IsLetterOrDigit(c) ? c : ' ');
        return [.. plain.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => w.Length > 1).Distinct()];
    }

    /// <summary>
    /// What the forms of a Dutch word share, only to compare two of them: without the plural or the -e of an adjective, a doubled
    /// letter once, and f/v, s/z alike ("bananen" and "banaan", "druiven" and "druif", "rode" and "rood").
    /// </summary>
    public static string Stem(string word)
    {
        if (word is "eieren" or "eitje" or "eitjes") return "ei";
        foreach (var ending in new[] { "en", "e", "s" })
            if (word.Length >= ending.Length + 3 && word.EndsWith(ending, StringComparison.Ordinal))
            {
                word = word[..^ending.Length];
                break;
            }
        var stem = new StringBuilder(word.Length);
        foreach (var c in word)
            if (stem.Length == 0 || stem[^1] != c) stem.Append(c);
        if (stem[^1] == 'v') stem[^1] = 'f';
        if (stem[^1] == 'z') stem[^1] = 's';
        return stem.ToString();
    }

    private static readonly string Date = Stem("dadels");
    private static readonly string Dried = Stem("gedroogd");
    private static readonly string Gouda = Stem("goudse");
    private static readonly string Average = Stem("gemiddeld");

    private static HashSet<string> Stems(params string[] words) => [.. words.Select(Stem)];

    private static readonly HashSet<string> Raw = Stems("rauw");
    private static readonly HashSet<string> Unprepared = Stems("onbereid", "gedroogd", "poeder", "geconcentreerd", "ongekookt");
    private static readonly HashSet<string> Cooked = Stems("gekookt", "gebakken", "bereid", "gestoofd", "gegrild", "gefrituurd");

    /// <summary>Words that describe the plain food rather than make it another one.</summary>
    private static readonly HashSet<string> Plain = Stems(
        "rauw", "gekookt", "bereid", "onbereid", "gemiddeld", "gem", "vers", "naturel", "gewoon", "standaard", "met", "zonder", "en", "in", "van",
        "schil", "vel", "wit", "halfvolle", "ongezouten", "kippenei", "filet", "kraan", "gezeefd", "tarwebrood", "gemengd", "gemengde");
}
