using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Exercises;

public sealed class ExerciseDisciplineTests
{
    [Fact]
    public void A_cardio_exercise_can_have_a_discipline()
    {
        var run = Exercise.Create("Run", "Running.", ExerciseType.Cardio, ["Quads"], discipline: CardioDiscipline.Run);
        Assert.Equal(CardioDiscipline.Run, run.Discipline);

        run.SetDiscipline(null);
        Assert.Null(run.Discipline);
    }

    [Fact]
    public void Only_a_cardio_exercise_has_one()
    {
        Assert.Throws<ArgumentException>(() =>
            Exercise.CreateCustom(new UserId(Guid.NewGuid()), "Squat", "Squat.", ExerciseType.Strength, ["Quads"], discipline: CardioDiscipline.Run));
        var squat = Exercise.Create("Squat", "Squat.", ExerciseType.Strength, ["Quads"]);
        Assert.Throws<ArgumentException>(() => squat.SetDiscipline(CardioDiscipline.Ride));
    }
}
