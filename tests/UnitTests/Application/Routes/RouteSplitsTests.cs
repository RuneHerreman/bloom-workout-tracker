using Bloom.Application.Routes;

namespace UnitTests.Application.Routes;

/// <summary>The per-kilometre splits behind the activity page's table and the assistant's get_splits.</summary>
public sealed class RouteSplitsTests
{
    /// <summary>2.5 km in 10 m steps at 4:00 min/km for the first km, 5:00 for the next, heart rate 150 then 160 then 170.</summary>
    private static (double[] Distance, double?[] Time, int?[] Hr, double?[] Ele) Run()
    {
        var d = Enumerable.Range(0, 251).Select(i => i * 10.0).ToArray();
        var t = d.Select(x => (double?)(x <= 1000 ? x * 0.24 : 240 + (x - 1000) * 0.3)).ToArray();
        var hr = d.Select(x => (int?)(x < 1000 ? 150 : x < 2000 ? 160 : 170)).ToArray();
        var ele = d.Select(x => (double?)(x / 100)).ToArray();
        return (d, t, hr, ele);
    }

    [Fact]
    public void A_run_is_split_per_km_with_pace_heart_rate_and_climb_and_a_short_last_part()
    {
        var (d, t, hr, ele) = Run();

        var splits = RouteSplits.Compute(d, t, hr, ele);

        Assert.Equal([1, 2, 3], splits.Select(s => s.Km));
        Assert.Equal([240, 300, 300], splits.Select(s => (int)s.PaceSecPerKm));
        Assert.Equal(1000, splits[0].DistanceM);
        Assert.Equal(500, splits[2].DistanceM);
        Assert.Equal(10, splits[0].EleDeltaM);
        Assert.Equal([150, 160, 170], splits.Select(s => s.AvgHr).Select(h => h!.Value / 10 * 10));
    }

    [Fact]
    public void Without_a_clock_or_heart_rate_there_is_nothing_to_divide_or_no_heart_rate()
    {
        var (d, t, _, _) = Run();

        Assert.Empty(RouteSplits.Compute(d, null, null, null));
        var splits = RouteSplits.Compute(d, t, null, null);
        Assert.All(splits, s => { Assert.Null(s.AvgHr); Assert.Null(s.EleDeltaM); });
    }

    [Fact]
    public void A_stub_under_a_hundred_metres_is_not_a_split()
    {
        var d = new[] { 0.0, 500, 1000, 1050 };
        double?[] t = [0, 120, 240, 252];

        Assert.Equal([1], RouteSplits.Compute(d, t, null, null).Select(s => s.Km));
    }
}
