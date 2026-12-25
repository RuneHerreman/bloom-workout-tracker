using Bloom.Application.SessionPlans;

namespace UnitTests.Application.SessionPlans;

/// <summary>The one rep max a plan is worked out from: high, but not the luckiest day.</summary>
public sealed class PlannedMaxTests
{
    private static readonly DateOnly Today = new(2026, 12, 10);

    /// <summary>Singles to failure, so a session's estimate is its weight; the last one is today, one every 3 days before.</summary>
    private static double Max(params double[] kg) => SessionPlanner.Maxes(new ExercisePast("kg",
        [.. kg.Reverse().Select((w, i) => (IReadOnlyList<StrengthSet>)[new StrengthSet(Today.AddDays(-3 * i), w, 1, 0)])], null, Calibration.None), Today).Recent;

    [Fact]
    public void One_lucky_day_does_not_set_the_weights() => Assert.Equal(100, Max(100, 100, 108, 100, 100, 100), 3);

    [Fact]
    public void Light_days_nobody_rated_do_not_drag_it_down() => Assert.Equal(100, Max(100, 80, 100, 82, 100, 100, 80, 100), 3);

    [Fact]
    public void Someone_who_adds_weight_every_session_gets_the_latest() => Assert.Equal(115, Max(100, 102.5, 105, 107.5, 110, 112.5, 115), 3);

    [Fact]
    public void One_session_is_all_there_is() => Assert.Equal(90, Max(90), 3);

    [Fact]
    public void Noisy_sessions_of_the_same_strength_stay_close_to_it()
    {
        var random = new Random(4);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        var people = Enumerable.Range(0, 2000).Select(_ => Enumerable.Range(0, 12).Select(_ => 100 + 3 * Normal()).ToArray()).ToList();

        Assert.InRange(people.Average(p => p.Max()), 104, 106);
        Assert.InRange(people.Average(p => Max(p)), 99, 103);
    }

    [Theory]
    [InlineData("Squat", true)]
    [InlineData("Safety Bar Squat", true)]
    [InlineData("Romanian Deadlift", true)]
    [InlineData("Belt Squat", false)]
    [InlineData("Pendulum Squat", false)]
    [InlineData("Sissy Squat", false)]
    [InlineData("Single Leg Hip Thrust", false)]
    [InlineData("Squat Jump", false)]
    public void Only_lifts_on_a_bar_get_the_ramp_from_the_bar(string name, bool barbell) => Assert.Equal(barbell, SessionPlanner.IsBarbell(name));
}
