using Bloom.Application.Nutrition;

namespace UnitTests.Application.Nutrition;

public class WeightProjectionTests
{
    private static IReadOnlyList<WeightProjection.Week> Run(double expenditure, double intake, int weeks = 8, double training = 0, double sdE = 100, double sdW = 0.3) =>
        WeightProjection.Project(80, expenditure, intake, weeks, training, sdE, sdW);

    [Fact]
    public void A_500_kcal_gap_drops_about_450_g_in_week_one_and_less_after_as_expenditure_falls()
    {
        var weeks = Run(2600, 2100);

        Assert.Equal(80 - 500 * 7 / 7700.0, weeks[0].WeightKg, 6);
        var firstDrop = 80 - weeks[0].WeightKg;
        var laterDrop = weeks[0].WeightKg - weeks[1].WeightKg;
        Assert.InRange(laterDrop, 0.40, firstDrop - 0.001);
        Assert.True(weeks[7].ExpenditureKcal < weeks[0].ExpenditureKcal);
    }

    [Fact]
    public void Intake_equal_to_expenditure_keeps_the_line_flat_inside_the_band()
    {
        var weeks = Run(2500, 2500);

        Assert.All(weeks, w =>
        {
            Assert.Equal(80, w.WeightKg, 6);
            Assert.InRange(80, w.LowKg, w.HighKg);
        });
    }

    [Fact]
    public void The_band_widens_with_the_weeks_and_with_a_wider_scatter()
    {
        var narrow = Run(2500, 2500, sdE: 50);
        var wide = Run(2500, 2500, sdE: 250);

        Assert.True(narrow[7].HighKg - narrow[7].LowKg > narrow[0].HighKg - narrow[0].LowKg);
        Assert.True(wide[7].HighKg - wide[7].LowKg > narrow[7].HighKg - narrow[7].LowKg);
    }

    [Fact]
    public void Two_added_runs_of_450_kcal_raise_expenditure_by_900_a_week()
    {
        var weeks = Run(2500, 2500, training: 2 * 450 / 7.0);

        Assert.Equal(2500 + 900 / 7.0, weeks[0].ExpenditureKcal, 6);
        Assert.True(weeks[0].WeightKg < 80);
    }

    [Fact]
    public void Fewer_sessions_lower_expenditure_the_same_way()
    {
        var weeks = Run(2500, 2500, training: -2 * 450 / 7.0);

        Assert.Equal(2500 - 900 / 7.0, weeks[0].ExpenditureKcal, 6);
        Assert.True(weeks[0].WeightKg > 80);
    }

    [Fact]
    public void The_scatter_needs_two_values()
    {
        Assert.Null(WeightProjection.Sd([1]));
        Assert.Equal(1, WeightProjection.Sd([1, 2, 3])!.Value, 6);
    }

    [Fact]
    public void Without_logged_sessions_a_run_is_a_MET_estimate()
    {
        // (9.8 - 1) x 80 kg x 40 min.
        Assert.Equal(469.3, WeightProjection.MetKcalPerSession(ActivityKind.Running, 80), 1);
    }
}
