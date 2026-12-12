using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>The read side of the health view (#41).</summary>
public sealed class GetHealthDataTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2025, 6, 10);
    private readonly UserId _user = EntityId.New<UserId>();

    private GetHealthData Get() => new(UnitOfWork, StubCurrentUser.With(_user));

    [Fact]
    public async Task Each_day_comes_from_the_preferred_source()
    {
        await DailyActivityRepository.Save(DailyActivity.Create(_user, Day, HealthDataSource.GoogleHealth, "g", steps: 9000));
        await DailyActivityRepository.Save(DailyActivity.Create(_user, Day, HealthDataSource.Garmin, "x", steps: 9500));
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user, Day, HealthDataSource.Ingest, "h", restingHr: 55));

        var output = await Get().Execute(new GetHealthDataInput(Day, Day));

        var activity = Assert.Single(output.Activity);
        Assert.Equal(("Garmin", 9500), (activity.Source, activity.Steps));
        Assert.Equal(55, Assert.Single(output.Heart).RestingHr);
    }

    [Fact]
    public async Task Sleep_is_returned_by_wake_date_within_the_range()
    {
        var end = new DateTime(2025, 6, 10, 6, 30, 0, DateTimeKind.Utc);
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.Oura, "n1", end.AddHours(-8), end, 120, asleepMin: 440, deepMin: 90));
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.Oura, "n0", end.AddDays(-5).AddHours(-8), end.AddDays(-5), 120, asleepMin: 400));

        var output = await Get().Execute(new GetHealthDataInput(Day.AddDays(-1), Day));

        var s = Assert.Single(output.Sleep);
        Assert.Equal((Day, 440, 90), (s.Date, s.AsleepMin, s.DeepMin));
    }

    [Fact]
    public async Task Sleep_carries_local_bedtime_and_wake_time_even_across_midnight()
    {
        // 22:50 to 06:30 local at +02:00 is 20:50 to 04:30 UTC.
        var end = new DateTime(2025, 6, 10, 4, 30, 0, DateTimeKind.Utc);
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.Oura, "n1", end.AddMinutes(-460), end, 120, asleepMin: 440));

        var s = Assert.Single((await Get().Execute(new GetHealthDataInput(Day, Day))).Sleep);

        Assert.Equal((new TimeOnly(22, 50), new TimeOnly(6, 30)), (s.Bedtime, s.WakeTime));
    }

    [Fact]
    public async Task Other_users_data_is_not_returned()
    {
        await DailyActivityRepository.Save(DailyActivity.Create(EntityId.New<UserId>(), Day, HealthDataSource.Garmin, "x", steps: 1));

        var output = await Get().Execute(new GetHealthDataInput(Day, Day));

        Assert.Empty(output.Activity);
    }

    [Fact]
    public async Task A_backwards_or_huge_range_is_rejected()
    {
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => Get().Execute(new GetHealthDataInput(Day, Day.AddDays(-1))));
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => Get().Execute(new GetHealthDataInput(Day, Day.AddDays(GetHealthData.MaxDays + 1))));
    }
}
