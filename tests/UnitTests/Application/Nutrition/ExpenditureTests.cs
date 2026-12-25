using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;

namespace UnitTests.Application.Nutrition;

/// <summary>The adaptive expenditure maths (#110): pure, so every acceptance criterion is a plain call.</summary>
public sealed class ExpenditureTests
{
    private static readonly DateOnly Start = new(2026, 10, 1);

    private static List<IntakeDay> Eating(int days, double kcal) =>
        Enumerable.Range(0, days).Select(i => new IntakeDay(Start.AddDays(i), kcal, Complete: true)).ToList();

    private static List<(DateOnly, double)> Weighing(int days, Func<int, double> kg) =>
        Enumerable.Range(0, days).Select(i => (Start.AddDays(i), kg(i))).ToList();

    private static DailyExpenditure Last(IEnumerable<IntakeDay> intake, IEnumerable<(DateOnly, double)> weights, double formula = 2_500, int days = 28) =>
        Expenditure.Calculate(intake, weights, formula, Start.AddDays(days - 1))[^1];

    [Theory]
    [InlineData(2_200)]
    [InlineData(2_500)]
    [InlineData(2_800)]
    [InlineData(3_200)]
    public void Steady_intake_and_a_flat_trend_end_up_at_the_intake(double formula)
    {
        var estimate = Last(Eating(28, 2_500), Weighing(28, _ => 80), formula);

        Assert.InRange(estimate.Kcal, 2_450, 2_550);
        Assert.Null(estimate.Reason);
    }

    [Theory]
    [InlineData(2_200)]
    [InlineData(2_500)]
    [InlineData(2_800)]
    [InlineData(3_200)]
    public void Losing_half_a_kilo_a_week_on_2500_means_burning_about_3050(double formula)
    {
        var estimate = Last(Eating(28, 2_500), Weighing(28, i => 80 - 0.5 / 7 * i), formula);

        Assert.InRange(estimate.Kcal, 2_950, 3_150);
        Assert.Equal(EstimateQuality.High, estimate.Quality);
    }

    [Fact]
    public void Under_a_week_of_complete_days_it_stays_on_the_formula_and_says_why()
    {
        var estimate = Last(Eating(6, 2_500), Weighing(28, _ => 80), formula: 2_310);

        Assert.Equal(2_310, estimate.Kcal);
        Assert.Equal(EstimateQuality.Formula, estimate.Quality);
        Assert.Equal(Expenditure.NeedsLogging, estimate.Reason);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(10)]
    [InlineData(14)]
    public void It_starts_from_the_latest_imported_estimate_up_to_two_weeks_before_the_first_day(int daysBefore)
    {
        var at = Start.AddDays(-daysBefore);
        ImportedExpenditure[] imported =
            [ImportedExpenditure.Create(at.AddDays(-1), 2_600), ImportedExpenditure.Create(at, 2_900), ImportedExpenditure.Create(Start.AddDays(1), 3_300)];

        var daily = Expenditure.Calculate(Eating(3, 2_500), [], 2_400, Start.AddDays(2), imported);

        Assert.All(daily, d => Assert.Equal((2_900, EstimateQuality.Imported, Expenditure.NeedsLogging), (d.Kcal, d.Quality, d.Reason)));
    }

    [Theory]
    [InlineData(-20)]
    [InlineData(-15)]
    [InlineData(1)]
    public void An_imported_estimate_out_of_reach_leaves_it_on_the_formula(int daysFromStart)
    {
        var imported = new[] { ImportedExpenditure.Create(Start.AddDays(daysFromStart), 2_900) };

        var first = Expenditure.Calculate(Eating(3, 2_500), [], 2_400, Start.AddDays(2), imported)[0];

        Assert.Equal((2_400, EstimateQuality.Formula), (first.Kcal, first.Quality));
    }

    [Fact]
    public void Your_own_data_moves_it_on_from_the_imported_estimate()
    {
        var daily = Expenditure.Calculate(Eating(28, 2_500), Weighing(28, _ => 80), 2_400, Start.AddDays(27),
            [ImportedExpenditure.Create(Start, 2_900)]);

        Assert.Equal(EstimateQuality.Imported, daily[0].Quality);
        Assert.Equal(EstimateQuality.High, daily[^1].Quality);
        Assert.InRange(daily[^1].Kcal, 2_450, 2_899);
    }

    [Fact]
    public void Without_enough_weigh_ins_it_stays_on_the_formula_and_says_why()
    {
        var estimate = Last(Eating(28, 2_500), [(Start, 80), (Start.AddDays(20), 80)], formula: 2_310);

        Assert.Equal(2_310, estimate.Kcal);
        Assert.Equal(Expenditure.NeedsWeighIns, estimate.Reason);
    }

    [Fact]
    public void An_incomplete_day_is_ignored()
    {
        var intake = Eating(28, 2_500);
        var withPartialDay = intake.Select(d => d.Date == Start.AddDays(20) ? d with { Kcal = 400, Complete = false } : d).ToList();
        var withoutThatDay = intake.Where(d => d.Date != Start.AddDays(20)).ToList();
        var weights = Weighing(28, i => 80 - 0.5 / 7 * i);

        Assert.Equal(Last(withoutThatDay, weights).Kcal, Last(withPartialDay, weights).Kcal);
        Assert.NotEqual(Last(withPartialDay.Select(d => d with { Complete = true }), weights).Kcal, Last(withPartialDay, weights).Kcal);
    }

    [Fact]
    public void A_single_odd_weigh_in_moves_it_less_than_the_daily_limit()
    {
        var weights = Weighing(28, _ => 80);
        weights[^1] = (weights[^1].Item1, 83);

        var daily = Expenditure.Calculate(Eating(28, 2_500), weights, 2_500, Start.AddDays(27));

        Assert.True(Math.Abs(daily[^1].Kcal - daily[^2].Kcal) < Expenditure.MaxDailyChange);
    }

    [Fact]
    public void It_never_moves_more_than_the_daily_limit()
    {
        // Eating far more than the formula while the weight stays flat: the data says 4000, the formula 2000.
        var daily = Expenditure.Calculate(Eating(40, 4_000), Weighing(40, _ => 80), 2_000, Start.AddDays(39));

        for (var i = 1; i < daily.Count; i++)
            Assert.True(Math.Abs(daily[i].Kcal - daily[i - 1].Kcal) <= Expenditure.MaxDailyChange + 1e-9);
    }

    [Fact]
    public void Nothing_logged_gives_no_estimates() =>
        Assert.Empty(Expenditure.Calculate([], [], 2_500, Start));

    [Fact]
    public void The_formula_matches_the_macro_calculator()
    {
        // Mifflin-St Jeor, 80 kg, 180 cm, 30, male = 1780; three sessions a week = moderate (1.55).
        Assert.Equal(1_780 * 1.55, Expenditure.Formula(new FormulaInputs(80, 180, 30, Sex.Male, null, 3)), 6);
        // Katch-McArdle with 20% body fat: 370 + 21.6 × 64 = 1752.4; no sessions = sedentary (1.2).
        Assert.Equal(1_752.4 * 1.2, Expenditure.Formula(new FormulaInputs(80, 180, 30, null, 20, 0)), 6);
    }

    [Fact]
    public void The_water_lost_in_the_first_week_of_a_diet_is_not_read_as_burned_fat()
    {
        // Burns 2,600. Eats that for five weeks, then 2,000: 1.5 kg of water goes in days, fat at 600 kcal a day.
        const int change = 35;
        var intake = Enumerable.Range(0, 77).Select(i => new IntakeDay(Start.AddDays(i), (i < change ? 2_600 : 2_000) + (i % 3 - 1) * 90, Complete: true)).ToList();
        var weights = Weighing(77, i => i < change ? 80 : 80 - 600.0 / 7_700 * (i - change) - 1.5 * (1 - Math.Exp(-(i - change) / 3.0)));

        var days = Expenditure.Calculate(intake, weights, 2_600, Start.AddDays(76));

        Assert.All(days.Skip(21), d => Assert.InRange(d.Kcal, 2_450, 2_750));
        Assert.Contains(days.Skip(change), d => d.Reason == Expenditure.WaterSettling);
        Assert.Null(days[^1].Reason);
        Assert.All(days.Take(change), d => Assert.NotEqual(Expenditure.WaterSettling, d.Reason));
    }
}
