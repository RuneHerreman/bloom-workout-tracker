using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Shared.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;

namespace UnitTests.Domain.Shared;

public sealed class ExerciseGroupTests
{
    private static ExerciseGroup G(string letter, int position) => ExerciseGroup.Create(letter, position);

    private static TemplateExercise Planned(int order, ExerciseGroup? group = null) =>
        TemplateExercise.Create(EntityId.New<ExerciseId>(), order, [PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 8)], group: group);

    private static LoggedExercise Logged(int order, ExerciseGroup? group = null) =>
        LoggedExercise.Create(EntityId.New<ExerciseId>(), order, [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, null)], group: group);

    [Fact]
    public void Create_NormalisesTheLetterAndLabelsAsA1()
    {
        var group = G("a", 1);

        Assert.Equal("A", group.Letter);
        Assert.Equal("A1", group.Label);
    }

    [Theory]
    [InlineData("", 1)]
    [InlineData("AB", 1)]
    [InlineData("1", 1)]
    [InlineData("A", 0)]
    [InlineData("A", -1)]
    public void Create_WithInvalidValues_Throws(string letter, int position) =>
        Assert.Throws<ArgumentException>(() => ExerciseGroup.Create(letter, position));

    [Fact]
    public void Template_WithTwoLinkedExercises_IsASuperset()
    {
        var template = WorkoutTemplate.Create(EntityId.New<UserId>(), "Push",
            [Planned(0, G("A", 1)), Planned(1, G("A", 2)), Planned(2)]);

        Assert.Equal(["A1", "A2", null], template.TemplateExercises.Select(e => e.Group?.Label));
    }

    [Fact]
    public void Template_WithTwoGroupsAndAPlainExercise_IsValid()
    {
        var template = WorkoutTemplate.Create(EntityId.New<UserId>(), "Full",
            [Planned(0, G("A", 1)), Planned(1, G("A", 2)), Planned(2), Planned(3, G("B", 1)), Planned(4, G("B", 2)), Planned(5, G("B", 3))]);

        Assert.Equal(6, template.TemplateExercises.Count);
    }

    [Fact]
    public void Template_Update_Unlinking_MakesTheExercisesNormalAgain()
    {
        var template = WorkoutTemplate.Create(EntityId.New<UserId>(), "Push", [Planned(0, G("A", 1)), Planned(1, G("A", 2))]);

        template.Update("Push", [Planned(0), Planned(1)]);

        Assert.All(template.TemplateExercises, e => Assert.Null(e.Group));
    }

    [Fact]
    public void Template_WithAGroupOfOne_Throws() =>
        Assert.Throws<ArgumentException>(() => WorkoutTemplate.Create(EntityId.New<UserId>(), "Push", [Planned(0, G("A", 1)), Planned(1)]));

    [Fact]
    public void Template_WithGapsInPositions_Throws() =>
        Assert.Throws<ArgumentException>(() => WorkoutTemplate.Create(EntityId.New<UserId>(), "Push", [Planned(0, G("A", 1)), Planned(1, G("A", 3))]));

    [Fact]
    public void Template_WithPositionsAgainstExerciseOrder_Throws() =>
        Assert.Throws<ArgumentException>(() => WorkoutTemplate.Create(EntityId.New<UserId>(), "Push", [Planned(0, G("A", 2)), Planned(1, G("A", 1))]));

    [Fact]
    public void Template_WithAGroupSplitByAnotherExercise_Throws() =>
        Assert.Throws<ArgumentException>(() => WorkoutTemplate.Create(EntityId.New<UserId>(), "Push",
            [Planned(0, G("A", 1)), Planned(1), Planned(2, G("A", 2))]));

    [Fact]
    public void Template_WithTheSameLetterReusedLater_Throws() =>
        Assert.Throws<ArgumentException>(() => WorkoutTemplate.Create(EntityId.New<UserId>(), "Push",
            [Planned(0, G("A", 1)), Planned(1, G("A", 2)), Planned(2, G("B", 1)), Planned(3, G("B", 2)), Planned(4, G("A", 1)), Planned(5, G("A", 2))]));

    [Fact]
    public void LoggedWorkout_KeepsTheGroupingOfItsExercises()
    {
        var workout = LoggedWorkout.Create(EntityId.New<UserId>(), "Push", [Logged(0, G("A", 1)), Logged(1, G("A", 2)), Logged(2)]);

        Assert.Equal(["A1", "A2", null], workout.LoggedExercises.Select(e => e.Group?.Label));
    }

    [Fact]
    public void LoggedWorkout_Update_Unlinking_MakesTheExercisesNormalAgain()
    {
        var workout = LoggedWorkout.Create(EntityId.New<UserId>(), "Push", [Logged(0, G("A", 1)), Logged(1, G("A", 2))]);

        workout.Update("Push", null, workout.LoggedAt, [Logged(0), Logged(1)]);

        Assert.All(workout.LoggedExercises, e => Assert.Null(e.Group));
    }

    [Fact]
    public void LoggedWorkout_WithAGroupOfOne_Throws() =>
        Assert.Throws<ArgumentException>(() => LoggedWorkout.Create(EntityId.New<UserId>(), "Push", [Logged(0, G("A", 1)), Logged(1)]));

    [Fact]
    public void LoggedWorkout_WithAGroupSplitByAnotherExercise_Throws() =>
        Assert.Throws<ArgumentException>(() => LoggedWorkout.Create(EntityId.New<UserId>(), "Push",
            [Logged(0, G("A", 1)), Logged(1), Logged(2, G("A", 2))]));
}
