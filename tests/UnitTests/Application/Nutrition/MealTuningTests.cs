using Bloom.Application.Nutrition;

namespace UnitTests.Application.Nutrition;

/// <summary>#290: the maths of fitting foods to macros and swapping an ingredient.</summary>
public sealed class MealTuningTests
{
    private static readonly Macros Oats = new(370, 13, 60, 7);
    private static readonly Macros Skyr = new(60, 11, 4, 0.2);
    private static readonly Macros Banana = new(90, 1, 20, 0.3);
    private static readonly Macros Chicken = new(165, 31, 0, 3.6);
    private static readonly Macros Rice = new(130, 2.7, 28, 0.3);
    private static readonly Macros Potato = new(77, 2, 17, 0.1);

    [Fact]
    public void Fit_60gProteinAnd700Kcal_LandsWithin10PercentOfBoth()
    {
        var target = new MacroTarget(700, 60);

        var grams = MealTuning.Fit([Oats, Skyr, Banana], [80, 150, 120], target);

        var off = MealTuning.Off(MealTuning.Total([Oats, Skyr, Banana], grams), target);
        Assert.All(off.Values, o => Assert.True(o <= 0.10, $"{o:P1} off"));
        Assert.All(grams, g => Assert.True(g is >= 0 and <= MealTuning.MaxGrams));
    }

    [Fact]
    public void Fit_AmountsAreRoundedTo5GramsOrWholeGramsWhenSmall()
    {
        var grams = MealTuning.Fit([Oats, Skyr], [80, 150], new MacroTarget(500, 40));

        Assert.All(grams, g => Assert.True(g < 20 ? g == Math.Round(g) : g % 5 == 0, $"{g}"));
    }

    [Fact]
    public void Fit_AMealThatAlreadyFits_StaysAsItIs()
    {
        var start = new double[] { 80, 200 };
        var totals = MealTuning.Total([Oats, Skyr], start);

        var grams = MealTuning.Fit([Oats, Skyr], start, new MacroTarget(totals.Kcal, totals.Protein));

        Assert.Equal(start, grams);
    }

    [Fact]
    public void Fit_OnlyKcalCounts_ProportionsStay()
    {
        var grams = MealTuning.Fit([Oats, Banana], [50, 100], new MacroTarget(MealTuning.Total([Oats, Banana], [100, 200]).Kcal, null));

        Assert.Equal([100, 200], grams);
    }

    [Fact]
    public void Swap_RiceForPotatoesKeepingProtein_ProteinWithin5Percent_PotatoesAtTheSameKcal()
    {
        IReadOnlyList<Macros> before = [Chicken, Rice];
        double[] grams = [150, 200];

        var swapped = MealTuning.Swap(before, grams, 1, Potato, null, KeptMacro.Protein);

        var was = MealTuning.Total(before, grams);
        var now = MealTuning.Total([Chicken, Potato], swapped);
        Assert.InRange(now.Protein, was.Protein * 0.95, was.Protein * 1.05);
        Assert.InRange(swapped[1], 330, 345);
        Assert.True(swapped[0] < 150, "the chicken makes up for the potatoes' extra protein");
        Assert.True(now.Carbs < was.Carbs + 10);
    }

    [Fact]
    public void Swap_KeepingKcal_OnlyTheNewFoodChanges()
    {
        var swapped = MealTuning.Swap([Chicken, Rice], [150, 200], 1, Potato, null, KeptMacro.Kcal);

        Assert.Equal(150, swapped[0]);
        Assert.InRange(MealTuning.Total([Chicken, Potato], swapped).Kcal, 507, 513);
    }

    [Fact]
    public void Swap_NoOtherFoodHasTheMacro_TheNewFoodsAmountKeepsIt()
    {
        var swapped = MealTuning.Swap([Rice, new Macros(900, 0, 0, 100)], [200, 10], 0, Potato, null, KeptMacro.Protein);

        Assert.InRange(MealTuning.Total([Potato, new Macros(900, 0, 0, 100)], swapped).Protein, 5.4 * 0.95, 5.4 * 1.05);
    }

    [Fact]
    public void Swap_GramsGiven_TheNewFoodKeepsThem()
    {
        var swapped = MealTuning.Swap([Chicken, Rice], [150, 200], 1, Potato, 250, KeptMacro.Protein);

        Assert.Equal(250, swapped[1]);
    }
}
