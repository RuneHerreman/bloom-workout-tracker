using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>What one piece of an everyday food weighs, for foods whose source has no portion (#277).</summary>
public sealed class TypicalPortionsTests
{
    [Theory]
    [InlineData("Tortilla wraps", "≈ 1 wrap", 60)]
    [InlineData("Tomatoes, grape, raw", "≈ 1 cherry tomato", 15)]
    [InlineData("Radishes, raw", "≈ 1 radish", 8)]
    [InlineData("Peppers, sweet, red, raw", "≈ 1 mini bell pepper", 40)]
    [InlineData("Cucumber, mini", "≈ 1 mini cucumber", 100)]
    [InlineData("Bread, wheat", "≈ 1 slice", 35)]
    [InlineData("Eggs, whole, raw", "≈ 1 egg", 50)]
    [InlineData("Coffee, brewed", "≈ 1 cup", 200)]
    [InlineData("Radijzen", "≈ 1 radish", 8)]             // a product named in Dutch
    [InlineData("Snoeptomaten", "≈ 1 cherry tomato", 15)]
    [InlineData("Eieren", "≈ 1 egg", 50)]
    public void A_food_gets_its_typical_piece_marked_as_an_estimate(string name, string portion, double grams)
    {
        Assert.Contains(TypicalPortions.For(name), p => p.Name == portion && p.Grams == (decimal)grams);
    }

    [Theory]
    [InlineData("Tomato soup")]
    [InlineData("Cheese, cottage, lowfat")]
    [InlineData("Rice, white, cooked")]
    public void Another_thing_made_from_it_or_an_unknown_food_has_none(string name)
    {
        Assert.Empty(TypicalPortions.For(name));
    }

    [Fact]
    public void A_weight_far_off_the_table_is_implausible()
    {
        Assert.False(TypicalPortions.Plausible("Tortilla wraps", 5));
        Assert.True(TypicalPortions.Plausible("Tortilla wraps", 62));
        Assert.True(TypicalPortions.Plausible("Rice, white", 3));   // knows nothing: no objection
    }

    [Fact]
    public void A_generic_foods_own_portions_come_first_and_a_unit_it_lacks_is_added_as_an_estimate()
    {
        var food = new GenericFood { Id = "usda:1", Dataset = "USDA", Name = "Tomatoes, grape, raw", Portions = [new GenericFoodPortion("1 cup", 149)] };

        var portions = GenericFoodDatabase.ToCandidate(food).Portions!;

        Assert.Equal([("1 cup", 149m), ("≈ 1 cherry tomato", 15m)], portions.Select(p => (p.Name, p.Grams)));
    }

    [Fact]
    public void A_generic_food_that_has_the_unit_already_keeps_only_its_own()
    {
        var food = new GenericFood { Id = "usda:2", Dataset = "USDA", Name = "Bread, wheat", Portions = [new GenericFoodPortion("1 slice", 28)] };

        Assert.Equal([("1 slice", 28m)], GenericFoodDatabase.ToCandidate(food).Portions!.Select(p => (p.Name, p.Grams)));
    }
}
