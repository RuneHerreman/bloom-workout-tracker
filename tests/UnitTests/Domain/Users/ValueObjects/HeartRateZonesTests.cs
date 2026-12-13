using Bloom.Domain.Users.ValueObjects;

namespace UnitTests.Domain.Users.ValueObjects;

public class HeartRateZonesTests
{
    [Fact]
    public void Max_hr_190_gives_the_percent_of_max_bounds()
    {
        var zones = HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null);

        Assert.Equal([114, 133, 152, 171], zones.UpperBounds);
    }

    [Fact]
    public void Heart_rate_reserve_adds_the_percentages_of_the_reserve_to_resting_hr()
    {
        var zones = HeartRateZones.Create(HeartRateZoneMethod.HeartRateReserve, 190, 50, null);

        Assert.Equal([134, 148, 162, 176], zones.UpperBounds);
    }

    [Fact]
    public void Lthr_uses_percentages_of_the_threshold()
    {
        var zones = HeartRateZones.Create(HeartRateZoneMethod.Lthr, null, null, 170);

        Assert.Equal([145, 153, 162, 170], zones.UpperBounds);
    }

    [Fact]
    public void Edited_bounds_are_kept_as_given()
    {
        var zones = HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null, [110, 130, 150, 170]);

        Assert.Equal([110, 130, 150, 170], zones.UpperBounds);
        Assert.Equal("110-130-150-170", zones.Fingerprint);
    }

    [Theory]
    [InlineData(HeartRateZoneMethod.MaxHr, null, null, null)]
    [InlineData(HeartRateZoneMethod.HeartRateReserve, 190, null, null)]
    [InlineData(HeartRateZoneMethod.HeartRateReserve, 190, 190, null)]
    [InlineData(HeartRateZoneMethod.Lthr, 190, 50, null)]
    [InlineData(HeartRateZoneMethod.MaxHr, 400, null, null)]
    [InlineData(HeartRateZoneMethod.Automatic, null, 50, null)]
    public void A_method_without_its_figures_is_rejected(HeartRateZoneMethod method, int? max, int? resting, int? lthr) =>
        Assert.ThrowsAny<ArgumentException>(() => HeartRateZones.Create(method, max, resting, lthr));

    [Theory]
    [InlineData(new[] { 110, 130, 150 })]
    [InlineData(new[] { 110, 130, 130, 170 })]
    [InlineData(new[] { 110, 130, 150, 300 })]
    [InlineData(new[] { 10, 130, 150, 170 })]
    public void Bounds_must_be_four_and_rise(int[] bounds) =>
        Assert.Throws<ArgumentException>(() => HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null, bounds));

    [Theory]
    [InlineData(60, 0)]
    [InlineData(114, 0)]
    [InlineData(114.5, 1)]
    [InlineData(152, 2)]
    [InlineData(171, 3)]
    [InlineData(172, 4)]
    [InlineData(210, 4)]
    public void A_heart_rate_falls_in_the_zone_whose_upper_bound_it_does_not_pass(double hr, int zone) =>
        Assert.Equal(zone, HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null).ZoneOf(hr));

    [Fact]
    public void Automatic_zones_are_a_share_of_max_heart_rate_whatever_the_resting_rate_and_are_never_hand_edited()
    {
        Assert.Equal([114, 133, 152, 171], HeartRateZones.Create(HeartRateZoneMethod.Automatic, 190, null, null).UpperBounds);
        Assert.Equal([114, 133, 152, 171], HeartRateZones.Create(HeartRateZoneMethod.Automatic, 190, 50, null).UpperBounds);
        Assert.Throws<ArgumentException>(() => HeartRateZones.Create(HeartRateZoneMethod.Automatic, 190, null, null, [110, 130, 150, 170]));
    }
}
