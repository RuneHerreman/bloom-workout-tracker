using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class BodyweightLoggingTests : ApplicationTestBase
{
    private static readonly DateOnly Monday = new(2026, 3, 2);

    private async Task<(User User, Exercise PullUp, Exercise Bench)> Seed()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 4, new DateOnly(1990, 1, 1));
        var pullUp = Exercise.Create("Pull Up", "x", ExerciseType.Strength, ["Lats"], bodyweightShare: 1m);
        var bench = Exercise.Create("Bench Press", "x", ExerciseType.Strength, ["Chest"]);
        await UserRepository.Save(user);
        await ExerciseRepository.Save(pullUp);
        await ExerciseRepository.Save(bench);
        return (user, pullUp, bench);
    }

    private async Task<decimal> Log(User user, Exercise exercise, decimal weight, DateTime? at = null, string unit = "Kg")
    {
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);
        var output = await useCase.Execute(new CreateLoggedWorkoutInput("Back",
            [new LoggedExerciseInput(exercise.Id.Value, 0, [new LoggedSetInput("Strength", 0, null, null, null, 8, weight, unit, null)])], LoggedAt: at));
        var saved = await LoggedWorkoutRepository.ById(EntityId.New<LoggedWorkoutId>(output.LoggedWorkoutId));
        return saved.Value.LoggedExercises[0].Sets[0].Weight!.Value;
    }

    [Theory]
    [InlineData(10)]
    [InlineData(-20)]
    [InlineData(-79.5)]
    public async Task Added_and_assisted_weight_is_kept_as_logged(decimal weight)
    {
        var (user, pullUp, _) = await Seed();
        Assert.Equal(weight, await Log(user, pullUp, weight));
    }

    [Theory]
    [InlineData(-80, "Kg")]
    [InlineData(-180, "Lbs")]
    public async Task Assistance_that_leaves_nothing_to_lift_says_why(decimal weight, string unit)
    {
        var (user, pullUp, _) = await Seed();
        var ex = await Assert.ThrowsAsync<InvalidLoadException>(() => Log(user, pullUp, weight, unit: unit));
        Assert.Contains("Pull Up", ex.Message);
        Assert.Contains("80 kg", ex.Message);
    }

    [Fact]
    public async Task Without_a_known_body_weight_assistance_is_kept_as_logged()
    {
        var (_, pullUp, _) = await Seed();
        var user = User.Register("new@example.com", "hash");
        await UserRepository.Save(user);

        Assert.Equal(-80, await Log(user, pullUp, -80));
    }

    [Fact]
    public async Task Weight_under_0_on_a_normal_exercise_is_refused()
    {
        var (user, _, bench) = await Seed();
        await Assert.ThrowsAsync<InvalidLoadException>(() => Log(user, bench, -5));
    }

    [Fact]
    public async Task The_weigh_in_of_that_day_decides_what_can_be_assisted()
    {
        var (user, pullUp, _) = await Seed();
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Monday, 60m, null, BodyMeasurementSource.Manual));

        await Assert.ThrowsAsync<InvalidLoadException>(() => Log(user, pullUp, -70, Monday.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc)));
    }

    [Fact]
    public async Task Someone_elses_bodyweight_exercise_takes_no_assistance()
    {
        var (user, _, _) = await Seed();
        var theirs = Exercise.CreateCustom(EntityId.New<UserId>(), "Ring Dip", "x", ExerciseType.Strength, ["Chest"], bodyweightShare: 1m);
        await ExerciseRepository.Save(theirs);
        await Assert.ThrowsAsync<InvalidLoadException>(() => Log(user, theirs, -5));
    }

    [Theory]
    [InlineData(10, 1, 90)]
    [InlineData(-20, 1, 60)]
    [InlineData(0, 0.64, 51.2)]
    [InlineData(-100, 1, 0)]
    public void The_total_load_is_the_share_of_body_weight_plus_what_was_logged(decimal weight, decimal share, decimal expected) =>
        Assert.Equal(expected, TotalLoad.Kg(weight, WeightUnit.Kg, share, 80m));

    [Fact]
    public void Body_weight_is_the_last_weigh_in_up_to_the_day_else_the_first_after_else_the_profiles()
    {
        var history = new BodyWeightHistory([(Monday.AddDays(10), 82m), (Monday, 80m)], 75m);
        Assert.Equal(80m, history.On(Monday.AddDays(-5)));
        Assert.Equal(80m, history.On(Monday));
        Assert.Equal(80m, history.On(Monday.AddDays(9)));
        Assert.Equal(82m, history.On(Monday.AddDays(10)));
        Assert.Equal(82m, history.On(Monday.AddDays(99)));
        Assert.Equal(75m, new BodyWeightHistory([], 75m).On(Monday));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1.1)]
    public void A_share_is_between_1_and_100_percent(decimal share) =>
        Assert.Throws<ArgumentException>(() => Exercise.Create("X", "x", ExerciseType.Strength, ["Lats"], bodyweightShare: share));

    [Fact]
    public void Cardio_is_never_a_bodyweight_exercise() =>
        Assert.Throws<ArgumentException>(() => Exercise.Create("X", "x", ExerciseType.Cardio, ["Lats"], bodyweightShare: 1m));
}
