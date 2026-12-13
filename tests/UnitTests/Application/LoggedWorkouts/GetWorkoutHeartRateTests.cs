using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Health;
using Bloom.Domain.Health.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

/// <summary>A merged recording shows the heart rate of its window, read from the stored samples.</summary>
public sealed class GetWorkoutHeartRateTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2026, 12, 10);
    private readonly UserId _user = EntityId.New<UserId>();

    private GetWorkoutHeartRate UseCase() => new(UnitOfWork, StubCurrentUser.With(_user));

    [Fact]
    public async Task Only_the_recordings_window_is_returned_in_seconds_from_its_start()
    {
        var start = Day.ToDateTime(new TimeOnly(10, 0), DateTimeKind.Utc);
        var log = LoggedWorkout.Create(_user, "Push", [], loggedAt: start);
        log.AttachActivity(WorkoutActivity.Create("google-health", "a-1", start, 600, 120, 300));
        await LoggedWorkoutRepository.Save(log);
        // 09:59 (before), 10:00, 10:05, 10:10 (the end), 10:11 (after).
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth,
            HeartRateSamples.Create([35940, 36000, 36300, 36600, 36660], [60, 100, 140, 120, 70])));

        var output = await UseCase().Execute(new GetWorkoutHeartRateInput(log.Id.Value));

        Assert.Equal(start, output.StartedAt);
        Assert.Equal(600, output.Seconds);
        Assert.Equal([new(0, 100), new(300, 140), new(600, 120)], output.Points);
        Assert.Equal(120, output.AvgBpm);
        Assert.Equal(140, output.MaxBpm);
    }

    [Fact]
    public async Task A_workout_without_a_recording_has_no_heart_rate()
    {
        var log = LoggedWorkout.Create(_user, "Push", []);
        await LoggedWorkoutRepository.Save(log);

        var output = await UseCase().Execute(new GetWorkoutHeartRateInput(log.Id.Value));

        Assert.Null(output.StartedAt);
        Assert.Empty(output.Points);
    }
}

/// <summary>Which peak belongs to which set: you confirm it once, a deleted set takes its peak along.</summary>
public sealed class ConfirmSetHeartRatePeaksTests : ApplicationTestBase
{
    private readonly UserId _user = EntityId.New<UserId>();

    private async Task<LoggedWorkout> Seed()
    {
        var log = LoggedWorkout.Create(_user, "Push",
            [LoggedExercise.Create(EntityId.New<Bloom.Domain.Exercises.ExerciseId>(), 0,
                [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2), LoggedSet.CreateStrength(1, 8, 60m, WeightUnit.Kg, 2)])]);
        log.AttachActivity(WorkoutActivity.Create("google-health", "a-1", DateTime.UtcNow, 600, 120, null));
        await LoggedWorkoutRepository.Save(log);
        return log;
    }

    private ConfirmSetHeartRatePeaks UseCase() => new(UnitOfWork, StubCurrentUser.With(_user));

    [Fact]
    public async Task Confirmed_peaks_are_kept_per_set()
    {
        var log = await Seed();

        await UseCase().Execute(new ConfirmSetHeartRatePeaksInput(log.Id.Value, [new(0, 1, 300), new(0, 0, 90)]));

        Assert.Equal([new SetHeartRatePeak(0, 0, 90), new SetHeartRatePeak(0, 1, 300)], log.Activity!.Peaks);
    }

    [Theory]
    [InlineData(0, 5, 100)]   // no such set
    [InlineData(0, 0, 601)]   // after the recording ended
    public async Task A_peak_that_doesnt_fit_the_workout_is_refused(int exercise, int set, int second)
    {
        var log = await Seed();

        await Assert.ThrowsAsync<Bloom.Shared.Exceptions.BloomGeneralException>(() =>
            UseCase().Execute(new ConfirmSetHeartRatePeaksInput(log.Id.Value, [new(exercise, set, second)])));
    }

    [Fact]
    public async Task Editing_away_a_set_drops_its_peak()
    {
        var log = await Seed();
        log.ConfirmSetPeaks([new(0, 0, 90), new(0, 1, 300)]);

        log.Update(log.Name, null, log.LoggedAt,
            [LoggedExercise.Create(log.LoggedExercises[0].ExerciseId, 0, [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2)])]);

        Assert.Equal([new SetHeartRatePeak(0, 0, 90)], log.Activity!.Peaks);
    }
}
