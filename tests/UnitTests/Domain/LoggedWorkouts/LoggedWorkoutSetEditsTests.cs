using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.DomainEvents;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.LoggedWorkouts;

/// <summary>Logging set by set, taking the last one back and fixing what's written on a workout (#287).</summary>
public sealed class LoggedWorkoutSetEditsTests
{
    private static readonly ExerciseId Bench = EntityId.New<ExerciseId>();
    private static readonly ExerciseId Squat = EntityId.New<ExerciseId>();

    private static LoggedWorkout Workout(params (ExerciseId Exercise, int Sets)[] exercises) =>
        LoggedWorkout.Create(EntityId.New<UserId>(), "Push", [.. exercises.Select((e, i) =>
            LoggedExercise.Create(e.Exercise, i, [.. Enumerable.Range(0, e.Sets).Select(s => LoggedSet.CreateStrength(s, 8, 100m, WeightUnit.Kg, 2))]))]);

    private static void Add(LoggedWorkout workout, ExerciseId exercise, decimal weight, int sets = 1)
    {
        var (order, from) = workout.NextSlot(exercise);
        workout.AddSets(LoggedExercise.Create(exercise, order,
            [.. Enumerable.Range(from, sets).Select(s => LoggedSet.CreateStrength(s, 5, weight, WeightUnit.Kg, 1))]));
    }

    [Fact]
    public void More_sets_of_the_last_exercise_go_on_its_end()
    {
        var workout = Workout((Bench, 2));

        Add(workout, Bench, 110m, sets: 2);

        var bench = Assert.Single(workout.LoggedExercises);
        Assert.Equal([0, 1, 2, 3], bench.Sets.Select(s => s.Order));
    }

    [Fact]
    public void An_exercise_done_again_after_another_is_a_new_one_at_the_end()
    {
        var workout = Workout((Bench, 3), (Squat, 3));

        Add(workout, Bench, 110m);

        Assert.Equal([Bench, Squat, Bench], workout.LoggedExercises.OrderBy(e => e.Order).Select(e => e.ExerciseId));
        Assert.Equal(3, workout.LoggedExercises.First(e => e.Order == 0).Sets.Count);
    }

    [Fact]
    public void Undo_takes_off_the_set_logged_last_even_when_it_was_an_earlier_exercise()
    {
        var workout = Workout((Bench, 3), (Squat, 3));
        Add(workout, Bench, 110m);

        var (exercise, set) = workout.RemoveLastSet();

        Assert.Equal(Bench, exercise);
        Assert.Equal(110m, set.Weight!.Value);
        Assert.Equal([Bench, Squat], workout.LoggedExercises.OrderBy(e => e.Order).Select(e => e.ExerciseId));
        Assert.All(workout.LoggedExercises, e => Assert.Equal(3, e.Sets.Count));
    }

    [Fact]
    public void Undo_keeps_the_last_set_of_a_workout()
    {
        var workout = Workout((Bench, 1));

        Assert.False(workout.CanRemoveLastSet);
        Assert.Throws<InvalidOperationException>(() => workout.RemoveLastSet());
        Assert.Single(workout.LoggedExercises);
    }

    [Fact]
    public void Sets_that_do_not_follow_on_are_refused()
    {
        var workout = Workout((Bench, 2));

        Assert.Throws<InvalidOperationException>(() => workout.AddSets(
            LoggedExercise.Create(Bench, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1)])));
        Assert.Throws<InvalidOperationException>(() => workout.AddSets(
            LoggedExercise.Create(Squat, 5, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1)])));
    }

    [Fact]
    public void Adding_and_undoing_raise_an_update()
    {
        var workout = Workout((Bench, 2));
        workout.ClearDomainEvents();

        Add(workout, Squat, 140m);
        workout.RemoveLastSet();

        Assert.Equal(2, workout.DomainEvents.OfType<LoggedWorkoutUpdated>().Count());
    }

    [Fact]
    public void Edit_changes_only_what_is_given_and_an_empty_note_clears_it()
    {
        var workout = LoggedWorkout.Create(EntityId.New<UserId>(), "Push", [LoggedExercise.Create(Bench, 0, [LoggedSet.CreateStrength(0, 8, 100m, WeightUnit.Kg, 2)])],
            note: "Felt heavy", loggedAt: new DateTime(2026, 12, 1, 18, 0, 0, DateTimeKind.Utc));

        Assert.True(workout.Edit(" Push day ", null, null));
        Assert.Equal(("Push day", "Felt heavy"), (workout.Name, workout.Note));

        Assert.True(workout.Edit(null, "", new DateTime(2026, 12, 1, 7, 0, 0, DateTimeKind.Utc)));
        Assert.Null(workout.Note);
        Assert.Equal(7, workout.LoggedAt.Hour);
        Assert.Equal("Push day", workout.Name);

        Assert.False(workout.Edit(null, null, null));
    }
}
