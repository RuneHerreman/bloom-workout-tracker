using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;

namespace UnitTests.Application.GoogleHealth;

public sealed class GoogleHealthMappingTests
{
    private static readonly DateTimeOffset Wake = new(2026, 3, 8, 7, 0, 0, TimeSpan.FromHours(1));

    private static GoogleSleepStage Stage(string type, double fromHoursBefore, double toHoursBefore) =>
        new(type, Wake.AddHours(-fromHoursBefore), Wake.AddHours(-toHoursBefore));

    [Fact]
    public void Staged_sleep_sums_minutes_per_stage_and_counts_awake_apart()
    {
        var m = GoogleHealthMapping.ToSleep(new GoogleSleepRecord("n", Wake.AddHours(-8), Wake,
            [Stage("LIGHT", 8, 5), Stage("DEEP", 5, 4), Stage("AWAKE", 4, 3.5), Stage("REM", 3.5, 2), Stage("LIGHT", 2, 0)]))!;

        Assert.Equal((300, 60, 90, 30, 450), (m.LightMin!.Value, m.DeepMin!.Value, m.RemMin!.Value, m.AwakeMin!.Value, m.AsleepMin));
        Assert.Equal(("sleep:n", 60), (m.ExternalId, m.UtcOffsetMinutes));
        Assert.Equal(new DateTime(2026, 3, 8, 6, 0, 0, DateTimeKind.Utc), m.EndUtc);
    }

    [Fact]
    public void Classic_sleep_has_time_asleep_but_no_stages()
    {
        var m = GoogleHealthMapping.ToSleep(new GoogleSleepRecord("n", Wake.AddHours(-7), Wake,
            [Stage("ASLEEP", 7, 3), Stage("RESTLESS", 3, 2.5), Stage("AWAKE", 2.5, 2), Stage("ASLEEP", 2, 0)]))!;

        Assert.Equal(390, m.AsleepMin);
        Assert.Equal(30, m.AwakeMin);
        Assert.Null(m.LightMin);
        Assert.Null(m.DeepMin);
    }

    [Fact]
    public void Sleep_without_stages_is_asleep_the_whole_time()
    {
        var m = GoogleHealthMapping.ToSleep(new GoogleSleepRecord("n", Wake.AddMinutes(-415), Wake, []))!;

        Assert.Equal(415, m.AsleepMin);
        Assert.Null(m.AwakeMin);
    }

    [Fact]
    public void Overlapping_stages_never_make_asleep_longer_than_the_session()
    {
        var m = GoogleHealthMapping.ToSleep(new GoogleSleepRecord("n", Wake.AddHours(-2), Wake,
            [Stage("LIGHT", 2, 0), Stage("DEEP", 2, 0)]))!;

        Assert.Equal(120, m.AsleepMin);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(25)]
    public void Sleep_Bloom_cant_store_is_skipped(int hours) =>
        Assert.Null(GoogleHealthMapping.ToSleep(new GoogleSleepRecord("n", Wake.AddHours(-hours), Wake, [])));

    [Fact]
    public void Heart_days_join_resting_hr_and_hrv_and_keep_days_with_only_one()
    {
        var d1 = new DateOnly(2026, 3, 1);
        var days = GoogleHealthMapping.HeartDays(
            [new GoogleDailyValue(d1, 51.6m), new GoogleDailyValue(d1.AddDays(1), 0)],
            [new GoogleDailyValue(d1, 62.4m), new GoogleDailyValue(d1.AddDays(2), 70m)]);

        Assert.Equal([(d1, 52, 62.4m), (d1.AddDays(2), null, 70m)], days);
    }

    [Theory]
    [InlineData("steps", GoogleHealthData.Steps)]
    [InlineData("sleep", GoogleHealthData.Sleep)]
    [InlineData("daily-resting-heart-rate", GoogleHealthData.Heart)]
    [InlineData("daily_heart_rate_variability", GoogleHealthData.Heart)]
    [InlineData("heart-rate", GoogleHealthData.None)]
    public void Notification_data_types_map_to_what_gets_refetched(string dataType, GoogleHealthData expected) =>
        Assert.Equal(expected, GoogleHealthMapping.DataOf(dataType));
}
