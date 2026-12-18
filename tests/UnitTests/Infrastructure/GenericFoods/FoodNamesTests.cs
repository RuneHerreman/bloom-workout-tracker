using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Generic food names in the person's language, only when every part is known.</summary>
public sealed class FoodNamesTests
{
    [Theory]
    [InlineData("Bananas, raw", "nl", "Banaan, rauw")]
    [InlineData("Rice, white, cooked", "nl", "Rijst, wit, gekookt")]
    [InlineData("Peppers, sweet, red, raw", "nl", "Paprika, rood, rauw")]
    [InlineData("Bananas, raw", "fr", "Banane, cru")]
    [InlineData("Bananas, raw", "de", "Banane, roh")]
    [InlineData("Bananas, raw", "en", "Bananas, raw")]
    [InlineData("Bananas, raw", null, "Bananas, raw")]
    [InlineData("Chicken, broilers or fryers, breast, raw", "nl", "Chicken, broilers or fryers, breast, raw")]
    [InlineData("Bananas, dehydrated", "nl", "Bananas, dehydrated")]
    public void A_name_is_translated_only_when_every_part_is_known(string name, string? language, string expected)
    {
        Assert.Equal(expected, FoodNames.Local(name, language));
    }
}
