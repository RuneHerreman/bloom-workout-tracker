using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.LoggedWorkouts;

/// <summary>How long a strength session took (#272).</summary>
public sealed class LoggedWorkoutSessionLengthTests
{
    private static readonly DateTime Start = new(2026, 12, 1, 18, 0, 0, DateTimeKind.Utc);

    private static LoggedWorkout Workout(double? minutes) => LoggedWorkout.Create(
        EntityId.New<UserId>(), "Lift", [], loggedAt: Start, startedAt: minutes is null ? null : Start,
        endedAt: minutes is { } m ? Start.AddMinutes(m) : null);

    [Theory]
    [InlineData(5, true)]
    [InlineData(240, true)]
    [InlineData(4.9, false)]
    [InlineData(241, false)]
    public void An_implausible_length_is_ignored(double minutes, bool kept)
    {
        var workout = Workout(minutes);

        Assert.Equal(kept ? Start : null, workout.StartedAt);
        Assert.Equal(kept ? Start.AddMinutes(minutes) : null, workout.EndedAt);
    }

    [Fact]
    public void An_edit_without_a_length_keeps_it_and_a_new_date_moves_it()
    {
        var workout = Workout(50);

        workout.Update("Lift", null, Start.AddDays(-1), []);

        Assert.Equal((Start.AddDays(-1), Start.AddDays(-1).AddMinutes(50)), (workout.StartedAt, workout.EndedAt));

        workout.Edit(null, null, Start);

        Assert.Equal((Start, Start.AddMinutes(50)), (workout.StartedAt, workout.EndedAt));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(50)]
    public void The_length_can_be_edited(int? recorded)
    {
        var workout = Workout(recorded);

        workout.Update("Lift", null, Start, [], sessionMinutes: 70);

        Assert.Equal((Start, Start.AddMinutes(70)), (workout.StartedAt, workout.EndedAt));

        workout.Update("Lift", null, Start, [], sessionMinutes: 0);

        Assert.Null(workout.StartedAt);
    }
}
