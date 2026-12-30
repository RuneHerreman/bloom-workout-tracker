using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;

namespace UnitTests.Domain.Users;

/// <summary>Automatic heart-rate zones: which max and resting heart rate Bloom picks, and where they came from.</summary>
public sealed class AutomaticHeartRateTests
{
    private static HeartRatePeak Peak(int bpm, int day) => new(bpm, new DateOnly(2026, 10, day));

    [Fact]
    public void Without_activities_the_max_is_estimated_from_age()
    {
        var a = AutomaticHeartRate.From([], 36, null);

        Assert.Equal(183, a.MaxHr); // 208 − 0.7 × 36
        Assert.Equal(MaxHrSource.Age, a.Source);
        Assert.Null(a.MaxHrOn);
        Assert.Equal(HeartRateZoneMethod.Automatic, a.Zones().Method);
        Assert.Equal([110, 128, 146, 165], a.Zones().UpperBounds);
    }

    [Fact]
    public void A_peak_two_activities_reached_raises_the_max_and_says_which_day()
    {
        var a = AutomaticHeartRate.From([Peak(160, 1), Peak(189, 3), Peak(186, 9)], 36, null);

        Assert.Equal(189, a.MaxHr);
        Assert.Equal(MaxHrSource.Activities, a.Source);
        Assert.Equal(new DateOnly(2026, 10, 3), a.MaxHrOn);
    }

    [Fact]
    public void A_lone_spike_is_not_a_max_heart_rate()
    {
        // 199 has no other activity near it; 188 is confirmed by 185.
        var a = AutomaticHeartRate.From([Peak(199, 2), Peak(188, 5), Peak(185, 6)], 36, null);

        Assert.Equal(188, a.MaxHr);
    }

    [Fact]
    public void Readings_far_above_the_age_estimate_are_sensor_glitches()
    {
        var a = AutomaticHeartRate.From([Peak(240, 2), Peak(238, 3)], 36, null);

        Assert.Equal(183, a.MaxHr);
        Assert.Equal(MaxHrSource.Age, a.Source);
    }

    [Fact]
    public void Activities_below_the_age_estimate_do_not_lower_the_max_on_their_own()
    {
        var a = AutomaticHeartRate.From([Peak(170, 2), Peak(168, 3)], 36, null);

        Assert.Equal(183, a.MaxHr);
    }

    [Fact]
    public void Three_all_out_sessions_below_the_age_estimate_do()
    {
        HeartRatePeak AllOut(int bpm, int day) => Peak(bpm, day) with { SessionRpe = 9 };

        var a = AutomaticHeartRate.From([AllOut(172, 2), AllOut(170, 5), AllOut(171, 9), Peak(150, 11)], 36, null);
        var two = AutomaticHeartRate.From([AllOut(172, 2), AllOut(170, 5), Peak(171, 9)], 36, null);
        var broken = AutomaticHeartRate.From([AllOut(120, 2), AllOut(121, 5), AllOut(119, 9)], 36, null);

        Assert.Equal((172, MaxHrSource.Activities, new DateOnly(2026, 10, 2)), (a.MaxHr, a.Source, a.MaxHrOn));
        Assert.Equal((183, MaxHrSource.Age), (two.MaxHr, two.Source));
        Assert.Equal((183, MaxHrSource.Age), (broken.MaxHr, broken.Source));
    }

    [Fact]
    public void A_known_resting_heart_rate_is_kept_but_the_zones_stay_a_share_of_max()
    {
        var a = AutomaticHeartRate.From([], 36, 50);

        Assert.Equal(50, a.RestingHr);
        Assert.Equal([110, 128, 146, 165], a.Zones().UpperBounds);
    }

    [Theory]
    [InlineData(20)]
    [InlineData(170)]
    public void An_implausible_resting_heart_rate_is_left_out(int resting) =>
        Assert.Null(AutomaticHeartRate.From([], 36, resting).RestingHr);

    [Fact]
    public void Without_an_age_it_estimates_for_30_and_says_so()
    {
        var a = AutomaticHeartRate.From([], null, null);

        Assert.Equal((187, MaxHrSource.Unknown), (a.MaxHr, a.Source));
    }
}
