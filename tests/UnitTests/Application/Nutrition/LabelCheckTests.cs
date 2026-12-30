using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;

namespace UnitTests.Application.Nutrition;

/// <summary>Clearly wrong labels, with records as Open Food Facts has them (#151).</summary>
public sealed class LabelCheckTests
{
    // double: attributes can't hold decimals.
    private static FoodCandidateNutrients Label(double kcal, double protein, double carbs, double fat, double? fibre = null,
        double? sugars = null, double? alcohol = null)
    {
        var other = new Dictionary<string, decimal>();
        if (sugars is { } s) other["sugars"] = (decimal)s;
        if (alcohol is { } a) other["alcohol"] = (decimal)a;
        return new FoodCandidateNutrients((decimal)kcal, (decimal)protein, (decimal)carbs, (decimal)fat, (decimal?)fibre, other);
    }

    [Theory]
    [InlineData(4, 0, 75, 12, null)]        // Nutella mignature
    [InlineData(118, 20, 0.5, 40, null)]    // Kipfilet with 40 g fat
    [InlineData(112, 1.2, 0.6, 4.1, null)]  // Kipfilet with 1.2 g protein
    [InlineData(0, 0, 10.6, 0, 10.6)]       // sugar without calories
    [InlineData(2070, 0, 0, 0, null)]       // over 900 kcal
    [InlineData(500, 24.7, 220, 73, null)]  // more than 100 g per 100 g
    public void Calories_that_cannot_fit_the_macros_contradict(double kcal, double protein, double carbs, double fat, double? sugars)
    {
        Assert.True(LabelCheck.Contradicts(Label(kcal, protein, carbs, fat, sugars: sugars)));
    }

    [Theory]
    [InlineData(539, 6.3, 57.5, 30.9, 0.0, 56.3, null)]  // Nutella
    [InlineData(0, 0, 0, 0, null, null, null)]           // water
    [InlineData(0, 0, 100, 0, null, 0.0, null)]          // erythritol
    [InlineData(175, 0.5, 72, 0.5, null, null, null)]    // sugar-free gum
    [InlineData(194, 1.4, 2.5, 0.2, 88.0, null, null)]   // psyllium
    [InlineData(221, 0, 0, 0, null, null, 31.6)]         // vodka
    [InlineData(85, 0.1, 2.6, 0, null, null, null)]      // wine nobody entered the alcohol of
    [InlineData(20, 0, 0.6, 0, null, null, null)]        // vinegar
    public void Odd_but_right_labels_do_not(double kcal, double protein, double carbs, double fat, double? fibre, double? sugars, double? alcohol)
    {
        var label = Label(kcal, protein, carbs, fat, fibre, sugars, alcohol);

        Assert.False(LabelCheck.Contradicts(label));
        Assert.Equal(label, LabelCheck.Corrected(label));
    }

    [Fact]
    public void Missing_values_are_not_wrong()
    {
        Assert.False(LabelCheck.Contradicts(new FoodCandidateNutrients(500, 1, null, 1, null)));
        Assert.False(LabelCheck.Contradicts(new FoodCandidateNutrients(null, 1, 2, 3, null)));
    }

    [Fact]
    public void Kilojoules_typed_as_calories_are_converted()
    {
        Assert.Equal(110.2m, LabelCheck.Corrected(Label(461, 18, 2.6, 3)).Kcal);   // Kipfilet
        Assert.Equal(539.2m, LabelCheck.Corrected(Label(2256, 6.3, 57.5, 30.9)).Kcal);
        // Wrong in another way: no telling which number is the typo, so nothing is made up.
        Assert.Equal(4m, LabelCheck.Corrected(Label(4, 0, 75, 12)).Kcal);
    }

    [Theory]
    [InlineData("Melk", 64d, 3.3d, 4.7d, 3.6d, true)]
    [InlineData("Coca-Cola Zero", 0.3d, 0d, 0d, 0d, true)]
    [InlineData("Eau minérale", 0d, 0d, 0d, 0d, true)]
    [InlineData("Lasagne", 0d, 0d, 0d, 0d, false)]          // zeros typed to get past the form
    [InlineData("Lasagne", null, 7d, 12d, 6d, false)]
    [InlineData("Lasagne", 130d, null, 12d, 6d, false)]
    [InlineData("Lasagne", 4500d, 7d, 12d, 6d, false)]
    [InlineData("Lasagne", 130d, 70d, 60d, 6d, false)]      // more than 100 g in 100 g
    [InlineData("1", 130d, 7d, 12d, 6d, false)]
    public void Only_products_with_believable_values_are_worth_listing(string name, double? kcal, double? protein, double? carbs, double? fat, bool usable)
    {
        var food = new FoodCandidate("12345678", name, null,
            new FoodCandidateNutrients((decimal?)kcal, (decimal?)protein, (decimal?)carbs, (decimal?)fat, null), null);

        Assert.Equal(usable, LabelCheck.Usable(food));
    }
}
