using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>The inside of one day of heart rate (#194).</summary>
public sealed class GetHeartRateDayTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2025, 6, 10);
    private readonly UserId _user = EntityId.New<UserId>();

    private Task<GetHeartRateDayOutput> Get(UserId user) =>
        new GetHeartRateDay(UnitOfWork, StubCurrentUser.With(user)).Execute(new GetHeartRateDayInput(Day));

    [Fact]
    public async Task Readings_are_averaged_per_five_minutes_and_a_gap_stays_a_gap()
    {
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth, HeartRateSamples.Create([0, 60, 299, 900], [60, 70, 80, 90])));

        var output = await Get(_user);

        Assert.Equal([new HeartRateSlot(0, 70), new HeartRateSlot(15, 90)], output.Slots);
    }

    [Fact]
    public async Task Every_reading_comes_along_only_when_asked_for()
    {
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth, HeartRateSamples.Create([0, 6, 86_399], [60, 70, 80])));

        var output = await new GetHeartRateDay(UnitOfWork, StubCurrentUser.With(_user)).Execute(new GetHeartRateDayInput(Day, Detail: true));

        Assert.Equal(17_280, output.Detail!.Count);
        Assert.Equal((60, 70, null, 80), (output.Detail[0], output.Detail[1], output.Detail[2], output.Detail[^1]));
        Assert.Null((await Get(_user)).Detail);
    }

    [Fact]
    public async Task A_local_day_runs_midnight_to_midnight_on_your_clock_across_two_utc_days()
    {
        // Brussels in June is UTC+2: 10 June local is 9 June 22:00 to 10 June 22:00 UTC.
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day.AddDays(-1), HealthDataSource.GoogleHealth,
            HeartRateSamples.Create([21 * 3600, 22 * 3600 + 60], [50, 60])));
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth,
            HeartRateSamples.Create([3600, 22 * 3600], [80, 99])));

        var output = await new GetHeartRateDay(UnitOfWork, StubCurrentUser.With(_user)).Execute(new GetHeartRateDayInput(Day, "Europe/Brussels"));

        Assert.Equal([new HeartRateSlot(0, 60), new HeartRateSlot(180, 80)], output.Slots);
        Assert.Equal((1440, 70m, 60, 80), (output.Minutes, output.AvgBpm!.Value, output.MinBpm!.Value, output.MaxBpm!.Value));
    }

    [Fact]
    public async Task The_day_the_clocks_go_forward_has_23_hours()
    {
        var output = await new GetHeartRateDay(UnitOfWork, StubCurrentUser.With(_user)).Execute(new GetHeartRateDayInput(new DateOnly(2026, 3, 29), "Europe/Brussels"));

        Assert.Equal(1380, output.Minutes);
    }

    [Fact]
    public async Task Another_users_day_is_not_returned()
    {
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth, HeartRateSamples.Create([0], [60])));

        Assert.Empty((await Get(EntityId.New<UserId>())).Slots);
    }
}
