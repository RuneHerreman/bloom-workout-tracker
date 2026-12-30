using Bloom.Application.Contracts;
using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

/// <summary>Active minutes per day next to what was logged (#394).</summary>
public sealed class GetActiveMinutesTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2026, 6, 10);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private async Task<GetActiveMinutesOutput> Get(FakeEnergyWorkoutsQuery? workouts = null, int days = 7)
    {
        await UserRepository.Save(_user);
        return await new GetActiveMinutes(UnitOfWork, StubCurrentUser.With(_user.Id), workouts ?? new FakeEnergyWorkoutsQuery())
            .Execute(new GetActiveMinutesInput(Day.AddDays(1 - days), Day));
    }

    private Task Store(HealthDataSource source, int? minutes, int? vigorous = null, int? light = null, int? steps = null, DateOnly? day = null) =>
        DailyActivityRepository.Save(DailyActivity.Create(_user.Id, day ?? Day, source, $"{source}-{day ?? Day}", steps, activeMinutes: minutes, vigorousMinutes: vigorous, lightMinutes: light));

    private static EnergyWorkoutData Workout(int hour, double? cardioMinutes = null, int sets = 0, double? length = null, int? recorded = null, int daysAgo = 0) => new(
        Guid.NewGuid(), Day.AddDays(-daysAgo).ToDateTime(new TimeOnly(hour, 0), DateTimeKind.Utc), sets,
        cardioMinutes is { } m ? [new EnergyCardioData("Cycling", m * 60, null)] : [], recorded * 60, null, Length: length is { } l ? TimeSpan.FromMinutes(l) : null);

    [Fact]
    public async Task Only_the_preferred_source_that_has_minutes_counts()
    {
        await Store(HealthDataSource.Garmin, 30, 10, 100);
        await Store(HealthDataSource.GoogleHealth, 50, 0, 200);
        // The preferred source only counted steps that day: the other's minutes are what there is.
        await Store(HealthDataSource.Garmin, null, steps: 9000, day: Day.AddDays(-1));
        await Store(HealthDataSource.GoogleHealth, 45, 5, 150, day: Day.AddDays(-1));

        var days = (await Get()).Days;

        Assert.Equal(
            [new(Day.AddDays(-1), "GoogleHealth", 45, 5, 150, 50), new(Day, "Garmin", 30, 10, 100, 40)], days);
    }

    [Fact]
    public async Task A_day_no_source_has_minutes_for_is_left_out_rather_than_zero()
    {
        await Store(HealthDataSource.GoogleHealth, null, steps: 5000);

        Assert.Empty((await Get()).Days);
    }

    [Fact]
    public async Task Logged_minutes_are_split_into_training_and_everyday()
    {
        var workouts = new FakeEnergyWorkoutsQuery(
            Workout(9, cardioMinutes: 40), Workout(18, sets: 12, length: 65), Workout(20, sets: 5), Workout(9, cardioMinutes: 20, sets: 10, recorded: 70, daysAgo: 1));
        workouts.Everyday.AddRange([Workout(7, cardioMinutes: 12), Workout(16, cardioMinutes: 13)]);

        // The one without a length can't be counted: the sets alone don't say.
        Assert.Equal([new(Day.AddDays(-1), 70, 0), new(Day, 105, 25)], (await Get(workouts)).Logged);

        _user.UpdatePreferences(new PreferenceChanges { EverydayActivityModule = false });
        Assert.All((await Get(workouts)).Logged, d => Assert.Equal(0, d.Everyday));
    }

    [Fact]
    public async Task A_log_counts_on_the_persons_own_day()
    {
        _user.SetTimeZone("Europe/Brussels");

        // 22:30 UTC is half past midnight there.
        var late = Workout(22, cardioMinutes: 30, daysAgo: 1) with { LoggedAt = Day.AddDays(-1).ToDateTime(new TimeOnly(22, 30), DateTimeKind.Utc) };

        Assert.Equal(Day, Assert.Single((await Get(new FakeEnergyWorkoutsQuery(late), days: 1)).Logged).Date);
    }

    [Fact]
    public async Task A_range_the_wrong_way_round_or_too_long_is_refused()
    {
        await UserRepository.Save(_user);
        var useCase = new GetActiveMinutes(UnitOfWork, StubCurrentUser.With(_user.Id), new FakeEnergyWorkoutsQuery());

        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => useCase.Execute(new GetActiveMinutesInput(Day, Day.AddDays(-1))));
        await Assert.ThrowsAsync<InvalidHealthRecordException>(() => useCase.Execute(new GetActiveMinutesInput(Day.AddDays(-GetHealthData.MaxDays - 1), Day)));
    }
}
