using Bloom.Application.SessionPlans;

namespace UnitTests.Application.SessionPlans;

// Barbell warm-ups land on round numbers: the bar, then 40/60/80% of the first set rounded to 10 kg (20 lb).
public class WarmUpRampTests
{
    private static decimal[] Weights(double firstSet, string unit = "kg") =>
        [.. SessionPlanner.AutoRamp(firstSet, unit).Select(s => s.Weight!.Value)];

    [Theory]
    [InlineData(70, new[] { 20.0, 40, 60 })]
    [InlineData(100, new[] { 20.0, 40, 60, 80 })]
    [InlineData(80, new[] { 20.0, 50, 70 })]
    [InlineData(140, new[] { 20.0, 60, 80, 110 })]
    [InlineData(62.5, new[] { 20.0, 40 })]
    public void Ramps_on_round_numbers(double firstSet, double[] expected) =>
        Assert.Equal([.. expected.Select(e => (decimal)e)], Weights(firstSet));

    [Fact]
    public void The_last_step_before_a_big_jump_is_a_single() =>
        Assert.Equal(1, SessionPlanner.AutoRamp(80, "kg")[^1].Reps);

    [Fact]
    public void No_ramp_when_the_set_is_barely_above_the_bar() => Assert.Empty(Weights(25));

    [Fact]
    public void Just_the_bar_for_a_light_set() => Assert.Equal([20m], Weights(32.5));

    [Fact]
    public void Pounds_start_from_the_45_lb_bar()
    {
        var ramp = Weights(225, "lbs");
        Assert.Equal(45m, ramp[0]);
        Assert.All(ramp.Skip(1), w => Assert.Equal(0m, w % 20));
    }
}
