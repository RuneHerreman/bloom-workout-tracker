using Bloom.Application.Routes;

namespace UnitTests.Application.Routes;

/// <summary>Climbing without the sensor's wobble, on tracks whose real climb is known.</summary>
public sealed class ClimbTests
{
    /// <summary>10 km with a height every <paramref name="step"/> metres; the noise wanders over <paramref name="correlationM"/>.</summary>
    private static List<(double, double)> Track(Func<double, double> height, double noiseSd, double correlationM, double step = 10)
    {
        var random = new Random(5);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        var keep = Math.Exp(-step / correlationM);
        var noise = noiseSd * Normal();
        return [.. Enumerable.Range(0, (int)(10_000 / step) + 1).Select(i =>
        {
            noise = keep * noise + noiseSd * Math.Sqrt(1 - keep * keep) * Normal();
            return (i * step, height(i * step) + noise);
        })];
    }

    private static double FiveHills(double m) => 10 - 10 * Math.Cos(2 * Math.PI * m / 2000);

    [Theory]
    [InlineData(3)]
    [InlineData(10)]
    [InlineData(30)]
    public void A_flat_run_with_a_barometer_climbs_nothing(double step) =>
        Assert.Equal((0, 0), Climb.Of(Track(_ => 20, 0.2, 5, step)));

    [Theory]
    [InlineData(3)]
    [InlineData(30)]
    public void Five_hills_of_20_m_are_100_m(double step)
    {
        var (gain, loss) = Climb.Of(Track(FiveHills, 0.2, 5, step));

        Assert.InRange(gain, 97, 103);
        Assert.InRange(loss, 97, 103);
    }

    [Fact]
    public void Gps_heights_add_tens_of_metres_not_hundreds()
    {
        var flat = Track(_ => 20, 3, 150);
        var raw = flat.Zip(flat.Skip(1), (a, b) => Math.Max(0, b.Item2 - a.Item2)).Sum();

        Assert.True(raw > 350, $"{raw}");
        Assert.InRange(Climb.Of(flat).GainM, 0, 60);
        Assert.InRange(Climb.Of(Track(FiveHills, 3, 150)).GainM, 90, 160);
    }

    [Fact]
    public void One_long_climb_counts_in_full() =>
        Assert.InRange(Climb.Of(Track(m => 0.08 * m, 3, 150)).GainM, 780, 820);

    [Fact]
    public void Fewer_than_two_heights_are_no_climb() => Assert.Equal((0, 0), Climb.Of([(0, 100)]));
}
