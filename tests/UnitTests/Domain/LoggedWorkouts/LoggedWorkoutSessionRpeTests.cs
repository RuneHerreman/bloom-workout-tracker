using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.DomainEvents;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.LoggedWorkouts;

public sealed class LoggedWorkoutSessionRpeTests
{
    private static LoggedWorkout NewWorkout(SessionRpe? rpe = null) =>
        LoggedWorkout.Create(
            EntityId.New<UserId>(),
            "Leg Day",
            [LoggedExercise.Create(EntityId.New<ExerciseId>(), 0, [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2)])],
            sessionRpe: rpe);

    [Fact]
    public void Create_WithoutRpe_ShouldBeNullNotZero()
    {
        Assert.Null(NewWorkout().SessionRpe);
    }

    [Fact]
    public void Create_WithRpe_ShouldKeepIt()
    {
        Assert.Equal(7, NewWorkout(SessionRpe.Create(7)).SessionRpe!.Value);
    }

    [Fact]
    public void RateSession_WithNewValue_ShouldSetItAndRaiseUpdatedOnce()
    {
        var workout = NewWorkout();

        var changed = workout.RateSession(SessionRpe.Create(8));

        Assert.True(changed);
        Assert.Equal(8, workout.SessionRpe!.Value);
        Assert.IsType<LoggedWorkoutUpdated>(workout.DomainEvents.Last());
        Assert.Equal(2, workout.DomainEvents.Count);
    }

    [Fact]
    public void RateSession_WithSameValue_ShouldRaiseNothing()
    {
        var workout = NewWorkout(SessionRpe.Create(8));
        var before = workout.DomainEvents.Count;

        var changed = workout.RateSession(SessionRpe.Create(8));

        Assert.False(changed);
        Assert.Equal(before, workout.DomainEvents.Count);
    }

    [Fact]
    public void RateSession_WithNull_ShouldClearTheRating()
    {
        var workout = NewWorkout(SessionRpe.Create(8));

        var changed = workout.RateSession(null);

        Assert.True(changed);
        Assert.Null(workout.SessionRpe);
    }

    [Fact]
    public void RateSession_ClearingAnUnratedWorkout_ShouldRaiseNothing()
    {
        var workout = NewWorkout();
        var before = workout.DomainEvents.Count;

        Assert.False(workout.RateSession(null));
        Assert.Equal(before, workout.DomainEvents.Count);
    }

    [Fact]
    public void Update_ShouldReplaceTheRating()
    {
        var workout = NewWorkout(SessionRpe.Create(3));

        workout.Update("Leg Day", null, DateTime.UtcNow, [], SessionRpe.Create(9));

        Assert.Equal(9, workout.SessionRpe!.Value);
    }
}
