using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Which generic food a word in a described meal means (#218).</summary>
public sealed class MealRankTests
{
    [Theory]
    [InlineData("rice", "Rice, white, cooked", "Rice, white, raw", "Rice flour, white", "Rice crackers", "Rice, brown, cooked")]
    [InlineData("chicken", "Chicken, breast, meat only, cooked, roasted", "Chicken, breast, raw", "Chicken, breast, breaded, fried", "Chicken, liver, cooked")]
    [InlineData("broccoli", "Broccoli, raw", "Broccoli, cooked, boiled", "Broccoli, frozen, cooked")]
    [InlineData("butter", "Butter", "Butter bean or yellow bean, raw", "Butter, salted, dry")]
    [InlineData("water", "Water", "Water convolvulus,raw", "Water, tonic")]
    [InlineData("chicken", "Chicken, meat only, cooked", "Chicken egg boiled", "Chicken, meat, raw")]
    [InlineData("nut", "Nuts", "Nut nougat raw paste")]
    [InlineData("milk", "Milk", "Milk, dry, not reconstituted", "Milk chocolate")]
    [InlineData("sugar", "Sugar", "Sugar pea raw")]
    [InlineData("egg", "Eggs boiled", "Egg white, cooked", "Egg, raw")]
    [InlineData("chocolate", "Chocolate", "Chocolate ice cream (with egg)")]
    public void The_plain_food_as_eaten_comes_first(string word, params string[] expected) =>
        Assert.Equal(expected[0], expected.Reverse().OrderBy(n => GenericFoodDatabase.MealRank(n, [word])).First());
}
