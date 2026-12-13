using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>One night over time, for the sleep day chart.</summary>
public sealed class GetSleepNightTests : ApplicationTestBase
{
    private static readonly DateOnly Morning = new(2026, 12, 10);
    private static readonly DateTime WakeUtc = new(2026, 12, 10, 6, 0, 0, DateTimeKind.Utc);
    private readonly UserId _user = EntityId.New<UserId>();

    private Task<GetSleepNightOutput> Get() =>
        new GetSleepNight(UnitOfWork, StubCurrentUser.With(_user)).Execute(new GetSleepNightInput(Morning));

    [Fact]
    public async Task The_longest_sleep_of_the_morning_comes_with_its_stages_in_minutes_on_the_sleepers_clock()
    {
        var stages = SleepStages.Create([new SleepStageSpan(SleepStageKind.Light, 0, 3600), new SleepStageSpan(SleepStageKind.Deep, 3600, 5400)]);
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.GoogleHealth, "night", WakeUtc.AddHours(-8), WakeUtc, 60, 420, stages: stages));
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.GoogleHealth, "nap", WakeUtc.AddHours(-1), WakeUtc.AddMinutes(-30), 60, 30));

        var night = (await Get()).Night!;

        Assert.Equal(new DateTimeOffset(2026, 12, 9, 23, 0, 0, TimeSpan.FromHours(1)), night.Start);
        Assert.Equal([new SleepStageSlice(SleepStageKind.Light, 0, 60), new SleepStageSlice(SleepStageKind.Deep, 60, 90)], night.Stages);
    }

    [Fact]
    public async Task A_night_imported_without_stages_has_only_its_totals()
    {
        await SleepSessionRepository.Save(SleepSession.Create(_user, HealthDataSource.GoogleHealth, "night", WakeUtc.AddHours(-8), WakeUtc, 60, 420, deepMin: 80));

        var night = (await Get()).Night!;

        Assert.Empty(night.Stages);
        Assert.Equal(80, night.DeepMin);
    }

    [Fact]
    public async Task No_sleep_is_null()
    {
        Assert.Null((await Get()).Night);
    }
}
