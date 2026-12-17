using Bloom.Infrastructure.Persistence;

namespace UnitTests.Infrastructure.Persistence;

/// <summary>Typo-tolerant food search when nothing matches as typed.</summary>
public class FuzzyWordsTests
{
    private static int? Match(string query, string text) => FuzzyWords.Distance(FuzzyWords.Words(query), FuzzyWords.Words(text));

    [Theory]
    [InlineData("skur", "Skyr", 1)]
    [InlineData("labert heijn", "Skyr Albert Heijn", 1)]
    [InlineData("chiken brest", "Chicken breast, raw", 2)]
    [InlineData("wholegrian", "Wholegrain bread", 1)]
    [InlineData("cote d or", "Côte d'Or", 0)]
    [InlineData("chic", "Chicken", 0)]
    public void A_typo_or_a_half_typed_word_still_matches(string query, string text, int edits) =>
        Assert.Equal(edits, Match(query, text));

    [Theory]
    [InlineData("egg", "Eel")]                // under 4 letters: exact only
    [InlineData("skyr", "Pizza")]
    [InlineData("skyr", "Syrup, maple")]      // a short word isn't a typo of another word's start
    [InlineData("banana bread", "Bananas, raw")] // every word has to match
    public void Too_far_off_is_no_match(string query, string text) => Assert.Null(Match(query, text));

    [Fact]
    public void A_swap_of_neighbours_is_one_edit() => Assert.Equal(1, FuzzyWords.Edits("labert", "albert"));
}
