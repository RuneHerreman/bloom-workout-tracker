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
    [InlineData("Pasta egg-free, boiled")]
    public void Another_thing_made_from_it_or_an_unknown_food_has_none(string name)
    {
        Assert.Empty(TypicalPortions.For(name));
    }

    [Theory]
    [InlineData("butter", 740, true, 10)]
    [InlineData("peanut butter", 600, true, 20)]
    [InlineData("almonds", 600, true, 25)]
    [InlineData("soup", 45, false, 250)]
    [InlineData("tangerines", 53, true, 75)]   // not a cup of sections
    [InlineData("lettuce", 16, true, 50)]       // not a head
    [InlineData("omelette plain", 160, true, 120)]
    [InlineData("unheard of oil", 900, false, 10)]
    [InlineData("zorbel", 520, false, 25)]    // not in the table: by how dense it is
    public void Without_an_amount_it_is_what_someone_usually_has(string words, int kcal, bool ownPortions, int grams)
    {
        Assert.Equal(grams, TypicalPortions.Serving(words.Split(' '), kcal, ownPortions)?.Grams);
    }

    [Fact]
    public void A_pepper_is_a_normal_one_before_a_mini_one() =>
        Assert.Equal(["≈ 1 bell pepper", "≈ 1 mini bell pepper"], TypicalPortions.For("Peppers, sweet, red, raw").Select(p => p.Name));

    [Fact]
    public void A_food_with_its_own_portions_and_no_row_keeps_them()
    {
        Assert.Null(TypicalPortions.Serving(["zorbel"], 520, known: true));
        Assert.Empty(TypicalPortions.For("Pudding, with boiled ham"));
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
