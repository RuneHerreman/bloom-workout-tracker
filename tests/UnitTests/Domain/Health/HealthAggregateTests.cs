using Bloom.Domain.Health;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Health;

public sealed class HealthAggregateTests
{
    private static readonly UserId User = EntityId.New<UserId>();
    private static readonly DateOnly Day = new(2026, 11, 11);

    private static DailyActivity Activity(HealthDataSource s = HealthDataSource.Garmin, DateOnly? day = null, int? steps = 8000) =>
        DailyActivity.Create(User, day ?? Day, s, "ext-1", steps: steps);

    private static HeartMetrics Heart(HealthDataSource s = HealthDataSource.Garmin, DateOnly? day = null, int? hr = 52) =>
        HeartMetrics.Create(User, day ?? Day, s, "ext-1", restingHr: hr);

    private static SleepSession Sleep(HealthDataSource s, DateTime start, DateTime end, int offset = 60, string id = "s") =>
        SleepSession.Create(User, s, id, start, end, offset, asleepMin: (int)Math.Min(360, (end - start).TotalMinutes));

    private static DateTime Utc(int d, int h, int m = 0) => new(2026, 11, d, h, m, 0, DateTimeKind.Utc);

    // DailyActivity

    [Fact]
    public void Activity_Create_ShouldKeepValues()
    {
        var a = DailyActivity.Create(User, Day, HealthDataSource.Garmin, "  abc  ", 9000, 450.46m, 6500m, 12, 45);

        Assert.Equal("abc", a.ExternalId);
        Assert.Equal(9000, a.Steps);
        Assert.Equal(450.5m, a.ActiveKcal);
        Assert.Equal(12, a.Floors);
        Assert.Equal(Day, a.Date);
    }

    [Theory]
    [InlineData(-1, null, null, null, null)]
    [InlineData(null, -1.0, null, null, null)]
    [InlineData(null, null, -5.0, null, null)]
    [InlineData(null, null, null, -1, null)]
    [InlineData(null, null, null, null, -1)]
    [InlineData(null, null, null, null, 1_441)] // more minutes than a day has
    public void Activity_Create_WithInvalidValue_ShouldThrow(int? steps, double? kcal, double? dist, int? floors, int? minutes) =>
        Assert.Throws<ArgumentException>(() => DailyActivity.Create(User, Day, HealthDataSource.Garmin, "x",
            steps, (decimal?)kcal, (decimal?)dist, floors, minutes));

    [Fact]
    public void Activity_Create_HasNoUpperLimitOnTotals()
    {
        // An ultramarathon day: no arbitrary "plausible" caps.
        var a = DailyActivity.Create(User, Day, HealthDataSource.Garmin, "ultra",
            steps: 350_000, activeKcal: 25_000m, distanceM: 1_000_000m, floors: 5_000);
        Assert.Equal(350_000, a.Steps);
        Assert.Equal(5_000, a.Floors);
    }

    [Fact]
    public void Activity_Create_WithNoMetric_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => DailyActivity.Create(User, Day, HealthDataSource.Garmin, "x"));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Activity_Create_WithEmptyExternalId_ShouldThrow(string id) =>
        Assert.Throws<ArgumentException>(() => DailyActivity.Create(User, Day, HealthDataSource.Garmin, id, steps: 1));

    [Fact]
    public void Activity_Create_WithTooLongExternalId_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => DailyActivity.Create(User, Day, HealthDataSource.Garmin, new string('x', 201), steps: 1));

    [Fact]
    public void Activity_GuidelineMinutes_CountVigorousTwiceAndLightNever()
    {
        var a = DailyActivity.Create(User, Day, HealthDataSource.GoogleHealth, "x", activeMinutes: 40, vigorousMinutes: 15, lightMinutes: 200);
        var unsplit = DailyActivity.Create(User, Day, HealthDataSource.Garmin, "x", activeMinutes: 40);

        Assert.Equal(55, a.GuidelineMinutes);
        Assert.Equal(40, unsplit.GuidelineMinutes);
        Assert.Null(DailyActivity.Create(User, Day, HealthDataSource.Garmin, "x", steps: 1).GuidelineMinutes);
    }

    [Theory]
    [InlineData(10, 11, null)] // more vigorous than active
    [InlineData(null, 5, null)] // vigorous of nothing
    [InlineData(10, null, -1)]
    [InlineData(10, null, 1_441)]
    public void Activity_Create_WithImpossibleSplit_ShouldThrow(int? active, int? vigorous, int? light) =>
        Assert.Throws<ArgumentException>(() => DailyActivity.Create(User, Day, HealthDataSource.Garmin, "x", steps: 1,
            activeMinutes: active, vigorousMinutes: vigorous, lightMinutes: light));

    [Fact]
    public void Activity_UpdateStepsAndMinutes_LeaveTheRestAlone()
    {
        var a = DailyActivity.Create(User, Day, HealthDataSource.GoogleHealth, "x", 9000, 450m, 6500m, 12, 45, 10, 120);

        a.UpdateSteps(9500);
        Assert.Equal((9500, 45, 10, 120, 12), (a.Steps, a.ActiveMinutes, a.VigorousMinutes, a.LightMinutes, a.Floors));

        a.UpdateActiveMinutes(50, 12, 130);
        Assert.Equal((9500, 50, 12, 130, 450m), (a.Steps, a.ActiveMinutes, a.VigorousMinutes, a.LightMinutes, a.ActiveKcal));
    }

    [Fact]
    public void Activity_Update_ShouldReplaceValues()
    {
        var a = Activity();

        a.Update(12000, 300m, null, null, 30);

        Assert.Equal(12000, a.Steps);
        Assert.Equal(300m, a.ActiveKcal);
        Assert.Equal(30, a.ActiveMinutes);
    }

    [Fact]
    public void Activity_Update_ToInvalid_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Activity().Update(-5, null, null, null, null));

    // HeartMetrics

    [Fact]
    public void Heart_Create_ShouldKeepValues()
    {
        var h = HeartMetrics.Create(User, Day, HealthDataSource.Oura, "h", 48, 65.46m, 97.5m, 14.2m, -0.456m);

        Assert.Equal(48, h.RestingHr);
        Assert.Equal(65.5m, h.HrvRmssdMs);
        Assert.Equal(-0.46m, h.SkinTempDeltaC);
    }

    [Theory]
    [InlineData(0, null, null, null, null)]
    [InlineData(null, 0.0, null, null, null)]
    [InlineData(null, null, -1.0, null, null)]
    [InlineData(null, null, 101.0, null, null)] // a percentage
    [InlineData(null, null, null, 0.0, null)]
    public void Heart_Create_WithInvalidValue_ShouldThrow(int? hr, double? hrv, double? spo2, double? resp, double? temp) =>
        Assert.Throws<ArgumentException>(() => HeartMetrics.Create(User, Day, HealthDataSource.Oura, "h",
            hr, (decimal?)hrv, (decimal?)spo2, (decimal?)resp, (decimal?)temp));

    [Fact]
    public void Heart_Create_HasNoPlausibilityRanges()
    {
        var h = HeartMetrics.Create(User, Day, HealthDataSource.Oura, "h",
            restingHr: 24, hrvRmssdMs: 450m, respiratoryRate: 70m, skinTempDeltaC: -7.5m);
        Assert.Equal(24, h.RestingHr);
        Assert.Equal(450m, h.HrvRmssdMs);
        Assert.Equal(-7.5m, h.SkinTempDeltaC);
    }

    [Fact]
    public void Heart_Create_WithNoMetric_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => HeartMetrics.Create(User, Day, HealthDataSource.Oura, "h"));

    [Fact]
    public void Heart_Update_ShouldReplaceValuesAndClearOthers()
    {
        var h = HeartMetrics.Create(User, Day, HealthDataSource.Oura, "h", 50, 60m);

        h.Update(55, null, 98m, null, null);

        Assert.Equal(55, h.RestingHr);
        Assert.Null(h.HrvRmssdMs);
        Assert.Equal(98m, h.SpO2Pct);
    }

    [Fact]
    public void Heart_Update_WithNoMetric_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Heart().Update(null, null, null, null, null));

    // SleepSession

    [Fact]
    public void Sleep_AcrossMidnight_BelongsToTheWakeDate()
    {
        // Local 23:30 on the 10th to 07:10 on the 11th at +60 = 22:30 UTC to 06:10 UTC.
        var s = Sleep(HealthDataSource.Garmin, Utc(10, 22, 30), Utc(11, 6, 10));

        Assert.Equal(new DateOnly(2026, 11, 11), s.Date);
    }

    [Fact]
    public void Sleep_WakeDate_UsesTheLocalOffset()
    {
        // 23:30 UTC at +120 is already 01:30 the next day locally.
        var s = SleepSession.Create(User, HealthDataSource.Garmin, "s", Utc(11, 16), Utc(11, 23, 30), 120, 400);

        Assert.Equal(new DateOnly(2026, 11, 12), s.Date);
    }

    [Fact]
    public void Sleep_EndBeforeStart_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Sleep(HealthDataSource.Garmin, Utc(11, 6), Utc(11, 5)));

    [Fact]
    public void Sleep_EndEqualToStart_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Sleep(HealthDataSource.Garmin, Utc(11, 6), Utc(11, 6)));

    [Fact]
    public void Sleep_LongerThan24Hours_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Sleep(HealthDataSource.Garmin, Utc(10, 5), Utc(11, 6)));

    [Fact]
    public void Sleep_NonUtcTimes_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => Sleep(HealthDataSource.Garmin,
            new DateTime(2026, 11, 10, 23, 0, 0, DateTimeKind.Local), new DateTime(2026, 11, 11, 7, 0, 0, DateTimeKind.Local)));

    [Theory]
    [InlineData(-1, 50, 80)]
    [InlineData(360, -1, 80)]
    [InlineData(360, 101, 80)]
    [InlineData(360, 50, -1)]
    [InlineData(360, 50, 101)]
    [InlineData(481, 50, 80)]
    public void Sleep_Create_WithInvalidValue_ShouldThrow(int asleep, double efficiency, int score) =>
        Assert.Throws<ArgumentException>(() => SleepSession.Create(User, HealthDataSource.Garmin, "s",
            Utc(10, 23), Utc(11, 7), 60, asleep, efficiencyPct: (decimal)efficiency, score: score));

    [Fact]
    public void Sleep_Update_ShouldChangeValuesAndRecomputeDate()
    {
        var s = Sleep(HealthDataSource.Garmin, Utc(10, 22), Utc(11, 6));

        s.Update(Utc(11, 22), Utc(12, 6), 60, 410, deepMin: 80, remMin: 90, lightMin: 240, awakeMin: 30, efficiencyPct: 93.46m, score: 81);

        Assert.Equal(new DateOnly(2026, 11, 12), s.Date);
        Assert.Equal(410, s.AsleepMin);
        Assert.Equal(80, s.DeepMin);
        Assert.Equal(93.5m, s.EfficiencyPct);
        Assert.Equal(81, s.Score);
    }

    [Fact]
    public void Sleep_Update_ToInvalid_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() =>
            Sleep(HealthDataSource.Garmin, Utc(10, 22), Utc(11, 6)).Update(Utc(11, 6), Utc(11, 5), 60, 100));

    // Source priority

    [Fact]
    public void Priority_PicksGarminOverGoogleHealth_ForTheSameDate()
    {
        var google = Activity(HealthDataSource.GoogleHealth, steps: 100);
        var garmin = Activity(HealthDataSource.Garmin, steps: 200);

        var picked = Assert.Single(HealthSourcePriority.PreferredPerDay([google, garmin]));

        Assert.Same(garmin, picked);
    }

    [Fact]
    public void Priority_FallsBackWhenOnlyOneSourceHasTheDate()
    {
        var d1 = new DateOnly(2026, 11, 10);
        var d2 = new DateOnly(2026, 11, 11);
        var garminD1 = Heart(HealthDataSource.Garmin, d1);
        var googleD1 = Heart(HealthDataSource.GoogleHealth, d1);
        var googleD2 = Heart(HealthDataSource.GoogleHealth, d2);

        var picked = HealthSourcePriority.PreferredPerDay([googleD2, googleD1, garminD1]);

        Assert.Equal([garminD1, googleD2], picked);
    }

    [Fact]
    public void Priority_ManualBeatsEverythingAndOrderIsComplete()
    {
        Assert.Equal(HealthDataSource.Manual, HealthSourcePriority.Default[0]);
        Assert.Equal(Enum.GetValues<HealthDataSource>().Length, HealthSourcePriority.Default.Distinct().Count());
        Assert.True(HealthSourcePriority.Rank(HealthDataSource.Garmin) < HealthSourcePriority.Rank(HealthDataSource.GoogleHealth));
    }

    [Fact]
    public void Priority_Sleep_KeepsAllSessionsOfTheWinningSourceForTheWakeDate()
    {
        var garminNight = Sleep(HealthDataSource.Garmin, Utc(10, 22), Utc(11, 6), id: "g1");
        var garminNap = Sleep(HealthDataSource.Garmin, Utc(11, 12), Utc(11, 13), id: "g2");
        var googleNight = Sleep(HealthDataSource.GoogleHealth, Utc(10, 22), Utc(11, 6), id: "x1");
        var googleOtherNight = Sleep(HealthDataSource.GoogleHealth, Utc(11, 22), Utc(12, 6), id: "x2");

        var picked = HealthSourcePriority.PreferredSleepPerDay([googleOtherNight, googleNight, garminNap, garminNight]);

        Assert.Equal([garminNight, garminNap, googleOtherNight], picked);
    }
}
