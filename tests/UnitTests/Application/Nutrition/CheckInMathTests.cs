using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Application.Nutrition;

/// <summary>The weekly check-in's suggestion (#111): goal rate, the weekly limit, the floor and the macros.</summary>
public sealed class CheckInMathTests
{
    private static readonly DateTime Start = new(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc);
    private const double Bmr = 1750;

    private static NutritionGoal Goal(WeightGoal goal, decimal rate, MacroSplit split = MacroSplit.Balanced, decimal protein = 2.2m) =>
        NutritionGoal.Create(EntityId.New<UserId>(), goal, rate, protein, split, DayOfWeek.Monday, Start);

    [Fact]
    public void Losing_half_a_percent_a_week_at_80_kg_from_2800_suggests_about_2360_with_macros_that_add_up()
    {
        var s = CheckInMath.Suggest(new CheckInInputs(2800, 80, Bmr, Goal(WeightGoal.Lose, 0.5m), PreviousKcal: null, LimitApplies: true));

        Assert.Equal(2360, s.Kcal);
        Assert.Equal(175, s.ProteinG); // 2.2 g/kg, to 5 g
        Assert.InRange(s.ProteinG * 4 + s.CarbsG * 4 + s.FatG * 9, s.Kcal - 10, s.Kcal + 10);
        Assert.False(s.FloorApplied);
        Assert.False(s.Limited);
        Assert.Equal(2800, s.ExpenditureKcal);
    }

    [Fact]
    public void A_400_kcal_jump_in_expenditure_moves_the_suggestion_by_at_most_150()
    {
        var s = CheckInMath.Suggest(new CheckInInputs(3200, 80, Bmr, Goal(WeightGoal.Maintain, 0), PreviousKcal: 2800, LimitApplies: true));

        Assert.Equal(2950, s.Kcal);
        Assert.True(s.Limited);
        Assert.Equal(2800, s.PreviousKcal);
    }

    [Fact]
    public void After_the_goal_changed_the_limit_does_not_apply()
    {
        var s = CheckInMath.Suggest(new CheckInInputs(3200, 80, Bmr, Goal(WeightGoal.Maintain, 0), PreviousKcal: 2800, LimitApplies: false));

        Assert.Equal(3200, s.Kcal);
        Assert.False(s.Limited);
    }

    [Fact]
    public void A_suggestion_below_the_floor_uses_the_floor_and_says_so()
    {
        // 1900 − 1 % of 80 kg a week (880 kcal/day) = 1020, under resting energy × 1.1 = 1925.
        var s = CheckInMath.Suggest(new CheckInInputs(1900, 80, Bmr, Goal(WeightGoal.Lose, 1m), PreviousKcal: 1950, LimitApplies: true));

        Assert.True(s.FloorApplied);
        Assert.Equal(1930, s.Kcal);
        Assert.False(s.Limited);
    }

    [Theory]
    [InlineData(MacroSplit.Balanced)]
    [InlineData(MacroSplit.LowFat)]
    [InlineData(MacroSplit.LowCarb)]
    public void Every_split_adds_up_and_low_carb_has_the_most_fat(MacroSplit split)
    {
        var (p, c, f) = CheckInMath.Macros(2500, 75, 1.8, split);

        Assert.InRange(p * 4 + c * 4 + f * 9, 2490, 2510);
        var (_, _, balancedFat) = CheckInMath.Macros(2500, 75, 1.8, MacroSplit.Balanced);
        if (split == MacroSplit.LowCarb) Assert.True(f > balancedFat);
        if (split == MacroSplit.LowFat) Assert.True(f < balancedFat);
    }

    [Fact]
    public void Balanced_matches_the_macro_calculator()
    {
        // macroTargets({ kcal: 2400, weightKg: 80, goal: "lose" }) in bodyMath.ts: 175 g protein, 65 g fat, 280 g carbs.
        Assert.Equal((175, 280, 65), CheckInMath.Macros(2400, 80, 2.2, MacroSplit.Balanced));
    }

    [Fact]
    public void Once_the_trend_reaches_the_target_weight_it_suggests_maintenance()
    {
        var goal = NutritionGoal.Create(EntityId.New<UserId>(), WeightGoal.Lose, 0.5m, 2.2m, MacroSplit.Balanced, DayOfWeek.Monday, Start, 80m);

        var reached = CheckInMath.Suggest(new CheckInInputs(2800, 79.8, Bmr, goal, PreviousKcal: null, LimitApplies: true));
        var notYet = CheckInMath.Suggest(new CheckInInputs(2800, 80.4, Bmr, goal, PreviousKcal: null, LimitApplies: true));

        Assert.Equal(2800, reached.Kcal);
        Assert.True(notYet.Kcal < 2800);
    }

    [Fact]
    public void A_gain_target_switches_to_maintenance_from_below()
    {
        var goal = NutritionGoal.Create(EntityId.New<UserId>(), WeightGoal.Gain, 0.25m, 1.8m, MacroSplit.Balanced, DayOfWeek.Monday, Start, 70m);

        Assert.Equal(2500, CheckInMath.Suggest(new CheckInInputs(2500, 70.2, Bmr, goal, PreviousKcal: null, LimitApplies: true)).Kcal);
        Assert.True(CheckInMath.Suggest(new CheckInInputs(2500, 69, Bmr, goal, PreviousKcal: null, LimitApplies: true)).Kcal > 2500);
    }
}
