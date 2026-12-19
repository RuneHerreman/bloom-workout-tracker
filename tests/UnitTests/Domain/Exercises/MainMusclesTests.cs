using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Exercises;

/// <summary>Main and helper muscles (#298): one or two main, listed first, always among the muscles.</summary>
public sealed class MainMusclesTests
{
    private static Exercise Custom(IEnumerable<string> muscles, IEnumerable<string>? main = null) =>
        Exercise.CreateCustom(EntityId.New<UserId>(), "Row", "Pull.", ExerciseType.Strength, muscles, mainMuscles: main);

    [Fact]
    public void Without_main_muscles_the_first_is_main()
    {
        var row = Custom(["Mid back", "Lats", "Biceps"]);

        Assert.Equal(["Mid back"], row.MainMuscles);
        Assert.Equal([true, false, false], row.TargetMuscles.Select(m => m.IsMain));
    }

    [Fact]
    public void Ticked_main_muscles_come_first_in_list_order()
    {
        var row = Custom(["Biceps", "Rear delts", "Mid back", "Lats"], ["lats", "Rhomboids"]);

        Assert.Equal(["Mid back", "Lats"], row.MainMuscles);
        Assert.Equal(["Mid back", "Lats", "Biceps", "Rear delts"], row.TargetMuscles.Select(m => m.Value));
    }

    [Fact]
    public void A_main_muscle_that_isnt_listed_is_refused()
    {
        var ex = Assert.Throws<ArgumentException>(() => Custom(["Chest", "Triceps"], ["Quads"]));
        Assert.Contains("Quads", ex.Message);

        var bench = Custom(["Chest", "Triceps"]);
        Assert.Throws<ArgumentException>(() => bench.SetMuscles(["Chest", "Triceps"], ["Front delts"]));
        Assert.Equal(["Chest"], bench.MainMuscles);
    }

    [Fact]
    public void More_than_two_main_muscles_is_refused() =>
        Assert.Throws<ArgumentException>(() => Custom(["Quads", "Glutes", "Hamstrings"], ["Quads", "Glutes", "Hamstrings"]));

    [Fact]
    public void Updating_keeps_the_ticked_main_muscles()
    {
        var press = Custom(["Front delts", "Triceps"]);

        press.Update("Press", "Push.", ExerciseType.Strength, ["Front delts", "Side delts", "Triceps"], mainMuscles: ["Side delts", "Front delts"]);

        Assert.Equal(["Front delts", "Side delts"], press.MainMuscles);
    }
}
