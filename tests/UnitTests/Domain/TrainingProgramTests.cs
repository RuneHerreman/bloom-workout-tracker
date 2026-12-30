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
        new UserId(Guid.NewGuid()), "Half", [ProgramDay.Create(DayOfWeek.Tuesday, Guid.NewGuid())],
        weeks.Select(w => ProgramWeek.Create(deload: w.Recovery, cardioKm: w.Km)));

    [Fact]
    public void A_day_holds_a_template()
    {
        Assert.Throws<ArgumentException>(() => ProgramDay.Create(DayOfWeek.Tuesday, Guid.Empty));
        Assert.True(ProgramDay.Create(DayOfWeek.Sunday, Guid.NewGuid(), true, true).FuelRehearsal);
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

    // ── Being sick (#395) ──

    /// <summary>Four weeks of Mondays and Thursdays, sick from the Tuesday of week 2.</summary>
    private static TrainingProgram Sick(bool repeats, params int[] skipped)
    {
        var program = TrainingProgram.Create(new UserId(Guid.NewGuid()), "Four weeks",
            [ProgramDay.Create(DayOfWeek.Monday, Guid.NewGuid()), ProgramDay.Create(DayOfWeek.Thursday, Guid.NewGuid())],
            [ProgramWeek.Create(3), ProgramWeek.Create(2), ProgramWeek.Create(1), ProgramWeek.Create(0)]);
        program.Start(Monday, repeats);
        program.SkipSick([.. skipped.Select(d => Monday.AddDays(d))]);
        return program;
    }

    private static readonly DateOnly SickFrom = Monday.AddDays(8);

    private static (ProgramReturnChoice, int?)[] Options(ProgramReturn? r) => [.. r!.Options.Select(o => (o.Choice, o.Week))];

    [Fact]
    public void After_being_sick_it_can_continue_repeat_a_week_or_stay_on_the_calendar()
    {
        var found = Sick(false, 10, 14, 17).ReturnAfterSick(SickFrom, Monday.AddDays(18));

        Assert.Equal(Monday.AddDays(21), found!.From);
        Assert.Equal([(ProgramReturnChoice.ContinueWhereLeftOff, 2), (ProgramReturnChoice.RepeatLastWeek, 1), (ProgramReturnChoice.CurrentWeek, 4)], Options(found));
    }

    [Fact]
    public void The_same_week_is_offered_once_and_a_program_that_ran_out_has_no_current_week()
    {
        // Back within the week it was left off in.
        Assert.Equal([(ProgramReturnChoice.RepeatLastWeek, 1), (ProgramReturnChoice.CurrentWeek, 2)],
            Options(Sick(false, 7).ReturnAfterSick(Monday.AddDays(7), Monday.AddDays(8))));
        // Left off in the first week: nothing to repeat.
        Assert.Equal([(ProgramReturnChoice.ContinueWhereLeftOff, 1), (ProgramReturnChoice.CurrentWeek, 2)],
            Options(Sick(false, 3).ReturnAfterSick(Monday.AddDays(1), Monday.AddDays(4))));
        // Back in the fifth week of four; one that repeats is in its first again.
        Assert.Null(Options(Sick(false, 10).ReturnAfterSick(SickFrom, Monday.AddDays(28)))[^1].Item2);
        Assert.Equal(1, Options(Sick(true, 10).ReturnAfterSick(SickFrom, Monday.AddDays(28)))[^1].Item2);
    }

    [Fact]
    public void Nothing_is_asked_without_skipped_workouts_with_a_race_or_when_it_does_not_run()
    {
        var back = Monday.AddDays(18);
        var skippedByHand = Sick(false);
        skippedByHand.Move(Monday.AddDays(10), null);
        Assert.Null(skippedByHand.ReturnAfterSick(SickFrom, back));

        var race = Sick(false, 10);
        race.Start(Monday, false, Guid.NewGuid(), Monday.AddDays(27));
        Assert.Null(race.ReturnAfterSick(SickFrom, back));

        var stopped = Sick(false, 10);
        stopped.Stop();
        Assert.Null(stopped.ReturnAfterSick(SickFrom, back));

        // Skipped while sick another time.
        Assert.Null(Sick(false, 3).ReturnAfterSick(SickFrom, back));
    }

    [Fact]
    public void Continuing_moves_the_weeks_along_and_brings_back_what_was_skipped_ahead()
    {
        var program = Sick(false, 10, 14, 17);

        // Better sooner than thought: Thursday the 17th day is still to come.
        program.Resume(SickFrom, Monday.AddDays(16), ProgramReturnChoice.ContinueWhereLeftOff);

        Assert.Equal([Monday.AddDays(10), Monday.AddDays(14)], program.Changes.Select(c => c.Date).Order());
        Assert.Equal((Monday.AddDays(14), 1), Assert.Single(program.Shifts) is var s ? (s.From, s.Weeks) : default);

        // Sick again a week later: counted from where it is now, so week 3 (was 4).
        program.SkipSick([Monday.AddDays(21), Monday.AddDays(24)]);
        Assert.Equal([(ProgramReturnChoice.ContinueWhereLeftOff, 3), (ProgramReturnChoice.RepeatLastWeek, 2), (ProgramReturnChoice.CurrentWeek, 4)],
            Options(program.ReturnAfterSick(Monday.AddDays(21), Monday.AddDays(25))));

        program.Start(Monday.AddDays(28), false);
        Assert.Empty(program.Shifts);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(ProgramReturnChoice.CurrentWeek)]
    public void Staying_on_the_calendar_shifts_nothing(ProgramReturnChoice? choice)
    {
        var program = Sick(false, 10);
        program.Resume(SickFrom, Monday.AddDays(18), choice);
        Assert.Empty(program.Shifts);
    }

    [Fact]
    public void A_choice_that_was_not_offered_is_refused_and_so_is_skipping_a_rest_day()
    {
        Assert.Throws<ArgumentException>(() => Sick(false).Resume(SickFrom, Monday.AddDays(18), ProgramReturnChoice.RepeatLastWeek));
        Assert.Throws<ArgumentException>(() => Sick(false, 1));
    }

    [Fact]
    public void A_workout_skipped_by_hand_is_not_brought_back()
    {
        var program = Sick(false);
        program.Move(Monday.AddDays(17), null);
        program.SkipSick([Monday.AddDays(17)]);
        program.Resume(SickFrom, Monday.AddDays(9), null);
        Assert.Equal(Monday.AddDays(17), Assert.Single(program.Changes).Date);
    }
}
