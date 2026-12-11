using Bloom.Application.Nutrition;

namespace UnitTests.Application.Nutrition;

/// <summary>Which records are the same food (#151).</summary>
public sealed class FoodIdentityTests
{
    [Theory]
    [InlineData("Volle melk", "Delhaize", "VOLLE MELK", "delhaize")]
    [InlineData("Volle melk", "Delhaize", "Melk, volle", "Delhaize")]
    [InlineData("Crème fraîche", "Boni", "Creme fraiche", "Boni")]
    [InlineData("Nutella", "Ferrero", "Nutella 400g", "Ferrero")]
    [InlineData("Cola", "Boni", "Cola (6 x 33 cl)", "Boni")]
    [InlineData("Skyr nature", "Yoplait", "Yoplait Skyr nature", "Yoplait")]
    [InlineData("Skyr", "Albert Heijn", "Skyr", "albert-heijn")]
    [InlineData("Volle melk", "Delhaize", "Volle melk", null)]
    [InlineData("Nutella", "Ferrero", "Nutella", "Nutella")]     // the brand says no more than the name
    [InlineData("Bananas, raw", null, "Bananas, Raw", null)]
    public void The_same_name_and_brand_is_the_same_food(string name, string? brand, string other, string? otherBrand)
    {
        Assert.True(FoodIdentity.Of(name, brand).Covers(FoodIdentity.Of(other, otherBrand)));
    }

    [Theory]
    [InlineData("Volle melk", "Delhaize", "Volle melk", "Campina")]
    [InlineData("Volle melk", null, "Volle melk", "Campina")]
    [InlineData("Skyr", "Danone", "Skyr vanille", "Danone")]
    [InlineData("20g protein bar", "Barebells", "10g protein bar", "Barebells")]
    [InlineData("Melk 1,5%", "Campina", "Melk 3,5%", "Campina")]
    [InlineData("%", null, "!", null)]
    public void Another_brand_or_name_is_another_food(string name, string? brand, string other, string? otherBrand)
    {
        Assert.False(FoodIdentity.Of(name, brand).Covers(FoodIdentity.Of(other, otherBrand)));
    }
}
