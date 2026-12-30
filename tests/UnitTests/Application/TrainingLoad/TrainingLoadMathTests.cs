using Bloom.Application.TrainingLoad;
using Bloom.Domain.Users;

namespace UnitTests.Application.TrainingLoad;

public sealed class TrainingLoadMathTests
{
    /// <summary>Expected values from a separate implementation (Python): y += (load - y) / days, from 0.</summary>
    [Fact]
    public void Fitness_and_fatigue_match_the_reference_on_a_fixed_sequence()
    {
        double[] loads = [300, 0, 450, 0, 0, 600, 0, 240, 360, 0, 0, 500, 0, 0];
        double[] fitness = [7.143, 6.973, 17.521, 17.104, 16.697, 30.585, 29.857, 34.860, 42.601, 41.587, 40.597, 51.535, 50.308, 49.110];
        double[] fatigue = [42.857, 36.735, 95.773, 82.091, 70.364, 146.026, 125.165, 141.570, 172.774, 148.092, 126.936, 180.231, 154.484, 132.415];

        var (a, b) = (0d, 0d);
        for (var i = 0; i < loads.Length; i++)
        {
            a = TrainingLoadMath.Ewma(a, loads[i], 42);
            b = TrainingLoadMath.Ewma(b, loads[i], 7);
            Assert.Equal(fitness[i], a, 0.1);
            Assert.Equal(fatigue[i], b, 0.1);
        }
    }

    [Fact]
    public void A_constant_load_is_approached_at_the_known_rate()
    {
        var y = 0d;
        for (var i = 0; i < 60; i++) y = TrainingLoadMath.Ewma(y, 100, 42);
        Assert.Equal(100 * (1 - Math.Pow(41 / 42d, 60)), y, 0.1);
    }

    /// <summary>By hand: HRr = (150-50)/(190-50) = 0.7143; e^(1.92 × 0.7143) = 3.941; 45 × 0.7143 × 0.64 × 3.941 = 81.07.</summary>
    [Fact]
    public void A_45_minute_run_at_150_gives_banisters_trimp()
    {
        Assert.Equal(81.07, TrainingLoadMath.BanisterTrimp(45, 150, 50, 190, Sex.Male), 0.01);
        // e^(1.67 × 0.7143) = 3.2964; 45 × 0.7143 × 0.86 × 3.2964 = 91.12
        Assert.Equal(91.12, TrainingLoadMath.BanisterTrimp(45, 150, 50, 190, Sex.Female), 0.01);
    }

    [Fact]
    public void A_heart_rate_below_resting_is_no_load() =>
        Assert.Equal(0, TrainingLoadMath.BanisterTrimp(45, 45, 50, 190, Sex.Male));

    [Fact]
    public void Edwards_weighs_minutes_by_their_zone() =>
        // 10×1 + 10×2 + 20×3 + 5×4 + 1×5
        Assert.Equal(115, TrainingLoadMath.EdwardsTrimp([600, 600, 1200, 300, 60]), 6);

    [Fact]
    public void Session_rpe_load_is_rating_times_minutes() => Assert.Equal(420, TrainingLoadMath.SessionRpeLoad(7, 60));

    [Fact]
    public void Intervals_weigh_more_than_their_average_heart_rate_and_a_steady_run_does_not()
    {
        int[] bounds = [114, 133, 152, 171];
        double Zones(double avg, params double[] minutes) =>
            TrainingLoadMath.BanisterTrimp(minutes.Sum(), avg, [.. minutes.Select(m => m * 60)], bounds, 50, 190, Sex.Male);
        double Average(double avg, double minutes) => TrainingLoadMath.BanisterTrimp(minutes, avg, 50, 190, Sex.Male);

        // 10 minutes easy, 4 × 4 at 178 with 3 minutes at 125 between, 5 easy: worked out per part it's this much.
        var real = Average(125, 27) + Average(178, 16);
        var average = (125 * 27 + 178 * 16) / 43.0;

        Assert.InRange(Average(average, 43) / real, 0.80, 0.95);
        Assert.InRange(Zones(average, 0, 27, 0, 0, 16) / real, 0.97, 1.03);
        Assert.Equal(Average(143, 45), Zones(143, 0, 0, 45, 0, 0), 6);
        Assert.Equal(Average(143, 45), TrainingLoadMath.BanisterTrimp(45, 143, null, bounds, 50, 190, Sex.Male), 6);
    }

    [Theory]
    [InlineData(50, 1)]
    [InlineData(91, 1)]
    [InlineData(92, 2)]   // 30%
    [InlineData(105, 2)]
    [InlineData(106, 3)]  // 40%
    [InlineData(133, 3)]
    [InlineData(134, 5)]  // 60%
    [InlineData(175, 5)]
    [InlineData(176, 8)]  // 90%
    [InlineData(195, 8)]
    public void Effort_follows_the_acsm_classes_of_heart_rate_reserve(double avgHr, int effort) =>
        Assert.Equal(effort, TrainingLoadMath.EstimatedEffort(avgHr, 50, 190));
}
