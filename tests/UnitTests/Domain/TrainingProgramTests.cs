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

    private static TrainingProgram Km(params (decimal Km, bool Recovery)[] weeks) => TrainingProgram.Create(
        new UserId(Guid.NewGuid()), "Half", [ProgramDay.Create(DayOfWeek.Tuesday, null, Guid.NewGuid())],
        weeks.Select(w => ProgramWeek.Create(deload: w.Recovery, cardioKm: w.Km)));

    [Fact]
    public void A_day_holds_a_template_a_cardio_session_or_both()
    {
        var both = ProgramDay.Create(DayOfWeek.Tuesday, Guid.NewGuid(), Guid.NewGuid());

        Assert.NotNull(both.TemplateId);
        Assert.NotNull(both.CardioSessionId);
        Assert.Throws<ArgumentException>(() => ProgramDay.Create(DayOfWeek.Tuesday, null, null));
        Assert.Throws<ArgumentException>(() => ProgramDay.Create(DayOfWeek.Tuesday, Guid.NewGuid(), null, longRun: true));
        Assert.True(ProgramDay.Create(DayOfWeek.Sunday, null, Guid.NewGuid(), true, true).FuelRehearsal);
    }

    [Fact]
    public void Cardio_grows_at_most_ten_percent_and_the_message_offers_the_most()
    {
        Km((30, false), (33, false));

        var error = Assert.Throws<ArgumentException>(() => Km((30, false), (34, false)));
        Assert.Contains("33 km", error.Message);
    }

    [Fact]
    public void A_week_after_a_recovery_week_is_held_against_the_last_hard_week()
    {
        Km((30, false), (20, true), (33, false));

        Assert.Throws<ArgumentException>(() => Km((30, false), (20, true), (34, false)));
    }

    [Fact]
    public void A_started_program_with_a_race_ends_on_race_day_and_stopping_clears_it()
    {
        var program = Program();
        var race = Guid.NewGuid();

        Assert.Throws<ArgumentException>(() => program.Start(Monday, true, race, Monday));
        program.Start(Monday, true, race, Monday.AddDays(84));

        Assert.Equal(Monday.AddDays(84), program.EndDate);
        Assert.False(program.Repeats);
        program.Stop();
        Assert.Null(program.RaceId);
    }
}
