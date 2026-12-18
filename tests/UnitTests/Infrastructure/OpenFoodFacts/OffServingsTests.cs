using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.OpenFoodFacts;

namespace UnitTests.Infrastructure.OpenFoodFacts;

/// <summary>The portion of a product from its label, and the servings that aren't believed (#277).</summary>
public sealed class OffServingsTests
{
    private static IReadOnlyList<FoodCandidatePortion> Read(string name, string? servingSize = null, decimal? servingQuantity = null, string? quantity = null, decimal? productQuantity = null) =>
        OffServings.Read(name, servingSize, servingQuantity, quantity, productQuantity);

    [Theory]
    [InlineData("1 wrap (62 g)", "1 wrap", 62)]
    [InlineData("2 tranches (40 g)", "1 tranche", 20)]
    [InlineData("3 slices 60g", "1 slice", 20)]
    [InlineData("2 Scheiben (50 g)", "1 scheibe", 25)]
    [InlineData("2 boterhammen (70 g)", "1 boterham", 35)]
    [InlineData("3 sneetjes (90 g)", "1 sneetje", 30)]
    [InlineData("30 g", "1 serving", 30)]
    [InlineData("1 serving (30 g)", "1 serving", 30)]
    [InlineData("250 ml", "1 serving", 250)]
    public void The_serving_size_on_the_label_names_one_piece(string label, string name, double grams)
    {
        var portion = Assert.Single(Read("Wortelwrap", servingSize: label));

        Assert.Equal(new FoodCandidatePortion(name, (decimal)grams), portion);
    }

    [Fact]
    public void A_pack_of_equal_pieces_gives_one_piece()
    {
        Assert.Equal(new FoodCandidatePortion("1 piece", 62), Assert.Single(Read("Mini wraps", quantity: "6 x 62 g")));
    }

    [Fact]
    public void A_pack_with_a_count_is_shared_out_and_named_after_what_is_counted()
    {
        var portion = Assert.Single(Read("Wraps", quantity: "370 g / 6 wraps"));

        Assert.Equal(new FoodCandidatePortion("1 wrap", 61.7m), portion);
    }

    [Fact]
    public void The_label_wins_over_the_crowd_entered_serving()
    {
        var portion = Assert.Single(Read("Wraps", servingSize: "1 wrap (62 g)", servingQuantity: 45));

        Assert.Equal(62, portion.Grams);
    }

    [Fact]
    public void A_serving_of_100_g_with_no_serving_text_is_a_copy_of_per_100_g()
    {
        Assert.Empty(Read("Skyr", servingQuantity: 100));
    }

    [Fact]
    public void A_serving_bigger_than_the_pack_is_not_believed()
    {
        Assert.Empty(Read("Chocolate bar", servingQuantity: 250, productQuantity: 45));
    }

    [Fact]
    public void A_serving_far_off_what_such_a_food_weighs_is_not_believed_and_the_typical_one_is_offered()
    {
        // 5 g for a wrap, when a wrap is about 60 g.
        var portion = Assert.Single(Read("Tortilla wraps", servingQuantity: 5));

        Assert.Equal(new FoodCandidatePortion("≈ 1 wrap", 60), portion);
    }

    [Fact]
    public void A_sensible_serving_is_offered_with_a_name_never_bare()
    {
        var portion = Assert.Single(Read("Skyr", servingQuantity: 150));

        Assert.Equal(new FoodCandidatePortion("1 serving", 150), portion);
    }

    [Fact]
    public void Nothing_on_the_label_and_nothing_typical_gives_no_portion()
    {
        Assert.Empty(Read("Wortelwrap"));
    }
}
