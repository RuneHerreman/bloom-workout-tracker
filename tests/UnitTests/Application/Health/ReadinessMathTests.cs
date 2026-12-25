using Bloom.Application.Health;

namespace UnitTests.Application.Health;

/// <summary>Readiness statistics on synthetic series (#88).</summary>
public sealed class ReadinessMathTests
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static readonly ReadinessOptions Options = new();

    /// <summary>Oldest first, the last one today.</summary>
    private static List<Reading> Series(int days, Func<int, double> value) =>
        [.. Enumerable.Range(0, days).Select(i => new Reading(Today.AddDays(i - days + 1), value(i)))];

    /// <summary>Day-to-day noise that averages out over a week.</summary>
    private static double Noise(int i) => new[] { 0.06, -0.04, 0.02, -0.06, 0.05, -0.05, 0.02 }[i % 7];

    private static SignalAssessment Assess(List<Reading> r) => ReadinessMath.Assess(r, Today, Options);

    [Fact]
    public void A_stable_series_is_within_normal()
    {
        Assert.Equal(SignalState.Within, Assess(Series(60, i => 4 + Noise(i))).State);
        Assert.Equal(SignalState.Within, Assess(Series(60, _ => 4)).State);
    }

    [Fact]
    public void A_gradual_decline_ends_below_normal() =>
        Assert.Equal(SignalState.Below, Assess(Series(60, i => 4 + Noise(i) - Math.Max(0, i - 30) * 0.01)).State);

    [Fact]
    public void A_single_bad_night_leaves_the_week_within_normal()
    {
        var a = Assess(Series(60, i => 4 + Noise(i) - (i == 58 ? 0.6 : 0)));

        Assert.Equal(SignalState.Within, a.State);
    }

    [Fact]
    public void Two_bad_nights_are_a_pattern() =>
        Assert.Equal(SignalState.Below, Assess(Series(60, i => 4 + Noise(i) - (i is 57 or 58 ? 0.6 : 0))).State);

    [Fact]
    public void A_week_one_swc_below_the_mean_is_below_and_just_inside_is_within()
    {
        // The last week sits where it averages exactly 1 SWC under the 60-day mean; the factor says how many SDs that is.
        var readings = Series(60, i => i < 53 ? 4 + Math.Sin(i / 4.0) * 0.2 : 3.9);
        var a = ReadinessMath.Assess(readings, Today, new ReadinessOptions(1));
        var exact = (a.Mean!.Value - a.Week!.Value) / (a.High!.Value - a.Mean.Value);

        Assert.True(exact > 0);
        Assert.Equal(SignalState.Below, ReadinessMath.Assess(readings, Today, new ReadinessOptions(exact)).State);
        Assert.Equal(SignalState.Within, ReadinessMath.Assess(readings, Today, new ReadinessOptions(exact * 1.01)).State);
    }

    [Fact]
    public void A_rise_is_above_normal() =>
        Assert.Equal(SignalState.Above, Assess(Series(60, i => 50 + (i >= 53 ? 5 : 0))).State);

    [Theory]
    [InlineData(0, BaselineState.NoData)]
    [InlineData(10, BaselineState.Building)]
    [InlineData(14, BaselineState.Provisional)]
    [InlineData(29, BaselineState.Provisional)]
    [InlineData(30, BaselineState.Stable)]
    public void The_baseline_settles_with_days(int days, BaselineState expected)
    {
        var a = Assess(Series(days, i => 4 + Noise(i)));

        Assert.Equal((expected, days), (a.Baseline, a.Days));
        Assert.Equal(expected is BaselineState.Provisional or BaselineState.Stable, a.State is not null);
    }

    [Fact]
    public void Readings_outside_the_sixty_days_dont_count() =>
        Assert.Equal(60, Assess(Series(200, i => i < 140 ? 99 : 4 + Noise(i))).Days);

    [Fact]
    public void A_week_with_hardly_any_readings_has_no_state()
    {
        var readings = Series(60, i => 4 + Noise(i)).Where(r => r.Date < Today.AddDays(-5)).ToList();

        Assert.Null(Assess(readings).State);
    }

    // ── Day-to-day variation (#253) ──

    private static SignalAssessment Variation(List<Reading> r) => ReadinessMath.AssessVariation(r, Today, Options);

    [Fact]
    public void A_week_of_big_swings_with_the_same_mean_is_above_the_usual_variation()
    {
        var swinging = Series(60, i => 4 + Noise(i) + (i >= 53 ? (i % 2 == 0 ? 0.5 : -0.5) : 0));

        var a = Variation(swinging);
        Assert.Equal(SignalState.Above, a.State);
        Assert.True(a.Week > a.High);
    }

    [Fact]
    public void Steady_readings_are_within_the_usual_variation()
    {
        Assert.Equal(SignalState.Within, Variation(Series(60, i => 4 + Noise(i))).State);
        Assert.Equal(SignalState.Within, Variation(Series(60, _ => 4)).State);
    }

    [Fact]
    public void One_very_unusual_reading_does_not_make_the_variation_above_on_its_own() =>
        Assert.NotEqual(SignalState.Above, Variation(Series(60, i => 4 + Noise(i) - (i == 58 ? 0.6 : 0))).State);

    [Theory]
    [InlineData(5)]
    [InlineData(13)]
    public void Under_14_days_there_is_no_variation_state(int days) =>
        Assert.Null(Variation(Series(days, i => 4 + Noise(i) + (i % 2 == 0 ? 0.5 : -0.5))).State);

    [Fact]
    public void Signals_a_little_off_together_count_and_a_single_one_does_not()
    {
        Assert.InRange(ReadinessMath.Combined([0.8, 0.8, 0.8]), ReadinessMath.ReducedFrom, ReadinessMath.LowFrom);
        Assert.True(ReadinessMath.Combined([0.8, 0, 0]) < ReadinessMath.ReducedFrom);
        // A good signal makes up for a bad one.
        Assert.True(ReadinessMath.Combined([1.5, -1, 0]) < ReadinessMath.ReducedFrom);
        Assert.Equal(0, ReadinessMath.Combined([]));
    }

    [Fact]
    public void Someone_whose_recovery_never_changes_is_mostly_normal_and_a_real_drop_is_seen()
    {
        double Reduced(double drop)
        {
            var random = new Random(9);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
            const int people = 600;
            return Enumerable.Range(0, people).Count(_ => ReadinessMath.Combined([.. Enumerable.Range(0, 3)
                .Select(_ => -Assess(Series(60, i => Normal() - (i >= 53 ? drop : 0))).Z!.Value)]) >= ReadinessMath.ReducedFrom) / (double)people;
        }

        Assert.InRange(Reduced(0), 0.03, 0.15);
        Assert.InRange(Reduced(1), 0.9, 1);
    }
}
