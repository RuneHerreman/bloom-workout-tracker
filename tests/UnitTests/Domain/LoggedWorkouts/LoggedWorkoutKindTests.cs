using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.DomainEvents;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.LoggedWorkouts;

public sealed class LoggedWorkoutKindTests
{
    [Fact]
    public void A_log_is_a_workout_unless_said_otherwise()
    {
        Assert.Equal(WorkoutKind.Workout, LoggedWorkout.Create(EntityId.New<UserId>(), "Run", []).Kind);
        Assert.Equal(WorkoutKind.Everyday, LoggedWorkout.Create(EntityId.New<UserId>(), "To school", [], kind: WorkoutKind.Everyday).Kind);
    }

    [Fact]
    public void Changing_the_kind_raises_an_update_once()
    {
        var log = LoggedWorkout.Create(EntityId.New<UserId>(), "To school", []);
        log.ClearDomainEvents();

        Assert.True(log.ChangeKind(WorkoutKind.Everyday));
        Assert.False(log.ChangeKind(WorkoutKind.Everyday));

        Assert.Equal(WorkoutKind.Everyday, log.Kind);
        Assert.IsType<LoggedWorkoutUpdated>(Assert.Single(log.DomainEvents));
    }

    [Fact]
    public void An_unknown_kind_is_refused() =>
        Assert.Throws<ArgumentException>(() => LoggedWorkout.Create(EntityId.New<UserId>(), "Run", [], kind: (WorkoutKind)9));

    [Fact]
    public void An_unknown_choice_of_kinds_is_refused() => Assert.Throws<ArgumentOutOfRangeException>(() => ((WorkoutKinds)9).Only());
}
