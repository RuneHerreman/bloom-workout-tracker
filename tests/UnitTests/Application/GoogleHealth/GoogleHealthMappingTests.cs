using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.Health;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

namespace UnitTests.Application.GoogleHealth;

public sealed class GoogleHealthMappingTests
{
    private static readonly DateTimeOffset Wake = new(2026, 3, 8, 7, 0, 0, TimeSpan.FromHours(1));

    private static SleepStage Stage(string type, double fromHoursBefore, double toHoursBefore) =>
        new(type, Wake.AddHours(-fromHoursBefore), Wake.AddHours(-toHoursBefore));

    [Fact]
    public void Staged_sleep_sums_minutes_per_stage_and_counts_awake_apart()
    {
        var m = HealthMapping.ToSleep(new SleepRecord("n", Wake.AddHours(-8), Wake,
            [Stage("LIGHT", 8, 5), Stage("DEEP", 5, 4), Stage("AWAKE", 4, 3.5), Stage("REM", 3.5, 2), Stage("LIGHT", 2, 0)]))!;

        Assert.Equal((300, 60, 90, 30, 450), (m.LightMin!.Value, m.DeepMin!.Value, m.RemMin!.Value, m.AwakeMin!.Value, m.AsleepMin));
        Assert.Equal(("sleep:n", 60), (m.ExternalId, m.UtcOffsetMinutes));
        Assert.Equal(new DateTime(2026, 3, 8, 6, 0, 0, DateTimeKind.Utc), m.EndUtc);
    }

    [Fact]
    public void Staged_sleep_keeps_the_night_over_time()
    {
        var m = HealthMapping.ToSleep(new SleepRecord("n", Wake.AddHours(-8), Wake,
            [Stage("LIGHT", 8, 5), Stage("DEEP", 5, 4), Stage("AWAKE", 4, 3.5), Stage("UNKNOWN", 3.5, 2), Stage("LIGHT", 2, 0)]))!;

        Assert.Equal(
            [new SleepStageSpan(SleepStageKind.Light, 0, 10_800), new SleepStageSpan(SleepStageKind.Deep, 10_800, 14_400),
             new SleepStageSpan(SleepStageKind.Awake, 14_400, 16_200), new SleepStageSpan(SleepStageKind.Light, 21_600, 28_800)],
            m.Stages!.Spans);
    }

    [Fact]
    public void Sleep_without_stages_has_no_timeline()
    {
        Assert.Null(HealthMapping.ToSleep(new SleepRecord("n", Wake.AddMinutes(-415), Wake, []))!.Stages);
    }

    [Fact]
    public void Classic_sleep_has_time_asleep_but_no_stages()
    {
        var m = HealthMapping.ToSleep(new SleepRecord("n", Wake.AddHours(-7), Wake,
            [Stage("ASLEEP", 7, 3), Stage("RESTLESS", 3, 2.5), Stage("AWAKE", 2.5, 2), Stage("ASLEEP", 2, 0)]))!;

        Assert.Equal(390, m.AsleepMin);
        Assert.Equal(30, m.AwakeMin);
        Assert.Null(m.LightMin);
        Assert.Null(m.DeepMin);
    }

    [Fact]
    public void Sleep_without_stages_is_asleep_the_whole_time()
    {
        var m = HealthMapping.ToSleep(new SleepRecord("n", Wake.AddMinutes(-415), Wake, []))!;

        Assert.Equal(415, m.AsleepMin);
        Assert.Null(m.AwakeMin);
    }

    [Fact]
    public void Overlapping_stages_never_make_asleep_longer_than_the_session()
    {
        var m = HealthMapping.ToSleep(new SleepRecord("n", Wake.AddHours(-2), Wake,
            [Stage("LIGHT", 2, 0), Stage("DEEP", 2, 0)]))!;

        Assert.Equal(120, m.AsleepMin);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(25)]
    public void Sleep_Bloom_cant_store_is_skipped(int hours) =>
        Assert.Null(HealthMapping.ToSleep(new SleepRecord("n", Wake.AddHours(-hours), Wake, [])));

    [Fact]
    public void Heart_days_join_resting_hr_and_hrv_and_keep_days_with_only_one()
    {
        var d1 = new DateOnly(2026, 3, 1);
        var days = HealthMapping.HeartDays(
            [new DailyHealthValue(d1, 51.6m), new DailyHealthValue(d1.AddDays(1), 0)],
            [new DailyHealthValue(d1, 62.4m), new DailyHealthValue(d1.AddDays(2), 70m)]);

        Assert.Equal([(d1, 52, 62.4m), (d1.AddDays(2), null, 70m)], days);
    }

    [Theory]
    [InlineData("steps", HealthData.Steps)]
    [InlineData("sleep", HealthData.Sleep)]
    [InlineData("daily-resting-heart-rate", HealthData.Heart)]
    [InlineData("daily_heart_rate_variability", HealthData.Heart)]
    [InlineData("heart-rate", HealthData.None)]
    public void Notification_data_types_map_to_what_gets_refetched(string dataType, HealthData expected) =>
        Assert.Equal(expected, GoogleHealthWebhookController.DataOf(dataType));
}
