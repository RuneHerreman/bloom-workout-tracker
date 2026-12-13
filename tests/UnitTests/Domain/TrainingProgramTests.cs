using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Domain.Users;

namespace UnitTests.Domain;

/// <summary>Templates on weekdays for a number of weeks (#156).</summary>
public sealed class TrainingProgramTests
{
    private static readonly DateOnly Monday = new(2026, 12, 7);

    private static TrainingProgram Program() => TrainingProgram.Create(
        new UserId(Guid.NewGuid()), "Push pull",
        [ProgramDay.Create(DayOfWeek.Monday, Guid.NewGuid())], [ProgramWeek.Create(), ProgramWeek.Create(1, -2, -1, true)]);

    [Fact]
    public void A_workout_moves_within_its_week_and_back()
    {
        var program = Program();
        program.Start(Monday, repeats: false);

        program.Move(Monday, Monday.AddDays(2));
        Assert.Equal(Monday.AddDays(2), Assert.Single(program.Changes).To);

        program.Move(Monday, null);
        Assert.Null(Assert.Single(program.Changes).To);

        program.Move(Monday, Monday);
        Assert.Empty(program.Changes);
    }

    [Fact]
    public void It_cannot_move_to_another_week_or_from_a_rest_day()
    {
        var program = Program();

        Assert.Throws<ArgumentException>(() => program.Move(Monday, Monday.AddDays(7)));
        Assert.Throws<ArgumentException>(() => program.Move(Monday.AddDays(1), null));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(17)]
    public void It_lasts_one_to_sixteen_weeks(int weeks) => Assert.Throws<ArgumentException>(() => TrainingProgram.Create(
        new UserId(Guid.NewGuid()), "Too long", [], Enumerable.Range(0, weeks).Select(_ => ProgramWeek.Create())));

    [Theory]
    [InlineData(-1, 0)]
    [InlineData(6, 0)]
    [InlineData(2, 6)]
    public void A_week_keeps_rir_and_reps_in_range(int rir, int repsDelta) =>
        Assert.Throws<ArgumentException>(() => ProgramWeek.Create(rir, repsDelta));

    [Fact]
    public void A_week_can_keep_the_templates_rir() => Assert.Null(ProgramWeek.Create(repsDelta: -2).Rir);
}
