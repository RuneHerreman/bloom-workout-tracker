using System.Globalization;
using System.Text;

namespace Bloom.Infrastructure.Persistence;

/// <summary>
/// Typo-tolerant matching for food search, used when the words as typed find nothing: "skur" finds "Skyr", "chiken"
/// "Chicken breast", "labert heijn" "Albert Heijn". Every word typed has to be near a word of the text (or the start of
/// one, so a half-typed word still counts); how near depends on its length, the same rule as the Open Food Facts query.
/// </summary>
public static class FuzzyWords
{
    /// <summary>Edits a word may be off by: none under 4 letters (too many short words are one letter apart), one up to 7, then two.</summary>
    public static int MaxEdits(string word) => word.Length < 4 ? 0 : word.Length < 8 ? 1 : 2;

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

    /// <summary>The edits it takes for every query word to find its word in the text; null when one is too far off.</summary>
    public static int? Distance(IReadOnlyList<string> query, IReadOnlyList<string> text)
    {
        if (query.Count == 0 || text.Count == 0) return null;
        var total = 0;
        foreach (var word in query)
        {
            var best = text.Min(t => WordDistance(word, t));
            if (best > MaxEdits(word)) return null;
            total += best;
        }
        return total;
    }

    private static int WordDistance(string word, string textWord)
    {
        if (textWord.Contains(word, StringComparison.Ordinal)) return 0;
        var best = Edits(word, textWord);
        // A word still being typed: compare with the text word's start, give or take a letter.
        for (var length = word.Length - 1; length <= word.Length + 1; length++)
            if (length > 0 && length < textWord.Length)
                best = Math.Min(best, Edits(word, textWord[..length]));
        return best;
    }

    /// <summary>Edits between two words, a swap of two neighbours counting as one ("labert", "albert").</summary>
    public static int Edits(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];
        for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (var j = 0; j <= b.Length; j++) d[0, j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1])
                    d[i, j] = Math.Min(d[i, j], d[i - 2, j - 2] + 1);
            }
        }
        return d[a.Length, b.Length];
    }
}
