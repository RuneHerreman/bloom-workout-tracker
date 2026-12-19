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

/// <summary>The heart rate per set: the peak and average around each set's peak, confirmed or guessed from the trace.</summary>
public sealed class GetWorkoutSetHeartRateTests : ApplicationTestBase
{
    private static readonly DateOnly Day = new(2026, 12, 10);
    private readonly UserId _user = EntityId.New<UserId>();

    private GetWorkoutSetHeartRate UseCase() =>
        new(UnitOfWork, StubCurrentUser.With(_user), new GetWorkoutHeartRate(UnitOfWork, StubCurrentUser.With(_user)));

    /// <summary>600 s at 10 s steps: resting 90 bpm with a sharp effort at 100 s (150) and at 400 s (160).</summary>
    private async Task<LoggedWorkout> Seed(params SetMarker?[] markers)
    {
        var start = Day.ToDateTime(new TimeOnly(10, 0), DateTimeKind.Utc);
        var log = LoggedWorkout.Create(_user, "Push",
            [LoggedExercise.Create(EntityId.New<Bloom.Domain.Exercises.ExerciseId>(), 0,
                [.. markers.Select((m, i) => LoggedSet.CreateStrength(i, 8, 60m, WeightUnit.Kg, 2, m))])], loggedAt: start);
        log.AttachActivity(WorkoutActivity.Create("google-health", "a-1", start, 600, 120, null));
        await LoggedWorkoutRepository.Save(log);
        var seconds = Enumerable.Range(0, 61).Select(i => i * 10).ToList();
        var bpm = seconds.Select(s => s switch { 100 => 150, 400 => 160, 90 or 110 => 120, 390 or 410 => 125, _ => 90 }).ToList();
        await HeartRateDayRepository.Save(HeartRateDay.Create(_user, Day, HealthDataSource.GoogleHealth,
            HeartRateSamples.Create(seconds.Select(s => 36000 + s).ToList(), bpm)));
        return log;
    }

    [Fact]
    public async Task Without_confirmed_peaks_each_set_gets_a_guess_from_the_trace()
    {
        var log = await Seed(null, null);

        var output = await UseCase().Execute(new GetWorkoutSetHeartRateInput(log.Id.Value));

        Assert.False(output.Confirmed);
        Assert.Equal([new SetHeartRateData(0, 0, 100, 150, 114), new SetHeartRateData(0, 1, 400, 160, 118)], output.Sets);
    }

    [Fact]
    public async Task Confirmed_peaks_win_and_a_warm_up_without_a_peak_is_left_out()
    {
        var log = await Seed(null, null);
        log.ConfirmSetPeaks([new(0, 0, 400)]);
        await LoggedWorkoutRepository.Save(log);

        var output = await UseCase().Execute(new GetWorkoutSetHeartRateInput(log.Id.Value));

        Assert.True(output.Confirmed);
        Assert.Equal([new SetHeartRateData(0, 0, 400, 160, 118)], output.Sets);
    }

    [Fact]
    public async Task A_warm_up_that_does_not_stand_out_is_dropped_so_the_work_sets_get_the_peaks()
    {
        var log = await Seed(SetMarker.WarmUp, null, null);

        var output = await UseCase().Execute(new GetWorkoutSetHeartRateInput(log.Id.Value));

        Assert.Equal([1, 2], output.Sets.Select(s => s.SetOrder));
        Assert.Equal([150, 160], output.Sets.Select(s => s.PeakBpm));
    }

    [Fact]
    public async Task A_workout_without_a_recording_has_no_sets_and_someone_elses_is_not_found()
    {
        var plain = LoggedWorkout.Create(_user, "Push", []);
        await LoggedWorkoutRepository.Save(plain);
        var theirs = LoggedWorkout.Create(EntityId.New<UserId>(), "Theirs", []);
        await LoggedWorkoutRepository.Save(theirs);

        Assert.Empty((await UseCase().Execute(new GetWorkoutSetHeartRateInput(plain.Id.Value))).Sets);
        await Assert.ThrowsAsync<Bloom.Shared.Exceptions.LoggedWorkoutNotFoundException>(() =>
            UseCase().Execute(new GetWorkoutSetHeartRateInput(theirs.Id.Value)));
    }
}
