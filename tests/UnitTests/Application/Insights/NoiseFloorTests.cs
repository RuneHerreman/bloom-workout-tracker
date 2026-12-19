using Bloom.Application.Insights;

namespace UnitTests.Application.Insights;

/// <summary>#327: a change is clear only beyond 2 × √2 × the typical error; fewer than 8 readings say nothing.</summary>
public sealed class NoiseFloorTests
{
    private static readonly DateOnly Today = new(2026, 12, 10);

    /// <summary>A flat 100 kg e1RM wobbling ±2% from day to day.</summary>
    private static List<NoiseReading> Wobbly(int count) =>
        Enumerable.Range(0, count).Select(i => new NoiseReading(Today.AddDays(-i * 5), i % 2 == 0 ? 102 : 98)).ToList();

    [Fact]
    public void A_one_percent_change_on_a_two_percent_wobble_is_within_the_normal_range() =>
        Assert.Equal(ChangeVerdict.WithinNoise, NoiseFloor.Judge(1, Wobbly(14), Today));

    [Fact]
    public void An_eight_percent_change_on_a_two_percent_wobble_is_clear() =>
        Assert.Equal(ChangeVerdict.Clear, NoiseFloor.Judge(8, Wobbly(14), Today));

    [Fact]
    public void A_drop_counts_as_much_as_a_rise() =>
        Assert.Equal(ChangeVerdict.Clear, NoiseFloor.Judge(-8, Wobbly(14), Today));

    [Fact]
    public void Fewer_than_eight_readings_give_no_verdict() =>
        Assert.Equal(ChangeVerdict.Unknown, NoiseFloor.Judge(8, Wobbly(7), Today));

    [Fact]
    public void Readings_older_than_ninety_days_do_not_count() =>
        Assert.Null(NoiseFloor.TypicalError(Enumerable.Range(0, 20).Select(i => new NoiseReading(Today.AddDays(-91 - i), 100)), Today));

    [Fact]
    public void A_steady_climb_is_not_noise()
    {
        var climb = Enumerable.Range(0, 12).Select(i => new NoiseReading(Today.AddDays(-i * 7), 100 - i)).ToList();
        Assert.True(NoiseFloor.TypicalError(climb, Today) < 1e-9);
    }
}
