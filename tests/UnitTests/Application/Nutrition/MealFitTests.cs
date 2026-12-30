using Bloom.Application.Nutrition;

namespace UnitTests.Application.Nutrition;

/// <summary>#181 and #182: fitting a meal, or one more food, to what a meal can hold.</summary>
public sealed class MealFitTests
{
    private static readonly Macros Day = new(2500, 150, 300, 80);

    private static FitItem Item(double kcal, double protein, double grams, double? portion = null) =>
        new(new NutrientsData((decimal)kcal, (decimal)protein, 0, 0), grams, portion);

    [Fact]
    public void AUsualDinner_IsScaledToTheBudget()
    {
        var fitted = MealFit.Fit([Item(175, 10, 400)], new Macros(840, 48, 0, 0), Day);

        Assert.Equal((480d, 840d, 48d), (fitted.Grams[0], Math.Round(fitted.Totals.Kcal), Math.Round(fitted.Totals.Protein)));
        Assert.Equal(1.2, fitted.Factor, 3);
    }

    [Fact]
    public void ATooBigMeal_IsAtMostHalved_AndFitsWorse()
    {
        var big = MealFit.Fit([Item(100, 5, 900)], new Macros(300, 15, 0, 0), Day);
        var right = MealFit.Fit([Item(100, 5, 300)], new Macros(300, 15, 0, 0), Day);

        Assert.Equal((0.5, 450d), (big.Factor, big.Grams[0]));
        Assert.True(big.Fit < right.Fit);
    }

    [Fact]
    public void ShortOnProtein_TheProteinMealFitsBetter()
    {
        var budget = new Macros(500, 40, 40, 15);
        var protein = MealFit.Fit([new FitItem(new NutrientsData(100, 10, 8, 3), 500, null)], budget, Day);
        var fat = MealFit.Fit([new FitItem(new NutrientsData(100, 1, 8, 7), 500, null)], budget, Day);

        Assert.True(protein.Fit > fat.Fit);
    }

    [Fact]
    public void AFoodWithSlices_ComesInWholeSlices() =>
        Assert.Equal(105, MealFit.Fit([Item(250, 10, 70, 35)], new Macros(260, 10, 0, 0), Day).Grams[0]);

    [Fact]
    public void LotsOfRoomLeft_GivesAQuarterMoreAtMost_AndNoExtraSauce()
    {
        var eggs = new FitItem(new NutrientsData(143, 12.6m, 0.7m, 9.5m), 165, 55);
        var bread = new FitItem(new NutrientsData(235, 10, 40, 2.5m), 100, null);
        var mayonnaise = new FitItem(new NutrientsData(700, 1, 2, 77), 40, null);
        var jam = new FitItem(new NutrientsData(250, 0, 60, 0), 25, null);

        var fitted = MealFit.Fit([eggs, bread, mayonnaise, jam], new Macros(3000, 200, 300, 100), Day);

        Assert.Equal((1.25, "220;125;40;25"), (fitted.Factor, string.Join(';', fitted.Grams)));
    }

    [Theory]
    [InlineData(100, 150)]  // capped at one and a half times the usual amount
    [InlineData(200, 255)]
    public void SkyrClosesTheProteinGap(double usual, double expected)
    {
        var scale = MealFit.Scale(new Macros(800, 50, 80, 20), Day);
        var grams = MealFit.Complement(new FitItem(new NutrientsData(60, 10, 4, 0), usual, null), new Macros(200, 25, 2, 1), scale);

        Assert.Equal(expected, grams);
    }
}
