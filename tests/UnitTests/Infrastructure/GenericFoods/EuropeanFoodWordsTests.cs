using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Dutch, French and British food words in USDA's American English (#151).</summary>
public sealed class EuropeanFoodWordsTests
{
    [Theory]
    [InlineData("Banaan", "banana")]
    [InlineData("kipfilet gekookt", "chicken breast cooked")]
    [InlineData("pommes de terre", "potato")]
    [InlineData("pomme", "apple")]
    [InlineData("crème", "cream")]
    [InlineData("pinda's", "peanut")]
    [InlineData("œuf", "egg")]
    [InlineData("courgette", "zucchini")]
    [InlineData("Ben & Jerry's", "Ben & Jerry's")]
    [InlineData("chicken breast", "chicken breast")]
    public void Known_words_are_replaced_and_the_rest_stays(string query, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query));
    }
}
