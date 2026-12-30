using Bloom.Application.Contracts;
using Bloom.Application.Goals;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.DomainEvents;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Injuries.ValueObjects;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Goals;

public sealed class GoalsUseCaseTests : ApplicationTestBase
{
    // A Thursday.
    private static readonly DateOnly Start = new(2026, 12, 10);

    private sealed class Clock : TimeProvider
    {
        public DateOnly Today { get; set; } = Start;
        public override DateTimeOffset GetUtcNow() => new(Today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);
    }

    private readonly Clock _clock = new();
    private readonly FakeTrainingSetsQuery _query = new();
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly Exercise _squat = Exercise.Create("Squat", "Squat", ExerciseType.Strength, ["Quads"]);
    private readonly Exercise _run = Exercise.Create("Outdoor Run", "Run", ExerciseType.Cardio, []);

    public GoalsUseCaseTests()
    {
        UserRepository.Save(_user);
        ExerciseRepository.Save(_squat);
        ExerciseRepository.Save(_run);
    }

    private StubCurrentUser Me => StubCurrentUser.With(_user.Id);

    private void Lift(int day, decimal kg, int reps = 1, int? rir = 0, SetMarker? marker = null, WeightUnit unit = WeightUnit.Kg) =>
        _query.Sets.Add(new TrainingSetData(Guid.NewGuid(), At(day), _squat.Id.Value, ExerciseType.Strength, marker, reps, rir, new WeightData { Value = kg, Unit = unit }, null, null));

    private void Run(int day, decimal km, double minutes) =>
        _query.Sets.Add(new TrainingSetData(Guid.NewGuid(), At(day), _run.Id.Value, ExerciseType.Cardio, null, null, null, null, new DistanceData { Value = km }, TimeSpan.FromMinutes(minutes)));

    private Task Weigh(int day, decimal kg, decimal? fat = null) => BodyMeasurementRepository.Save(BodyMeasurement.Create(_user.Id, Start.AddDays(day), kg, fat, BodyMeasurementSource.Manual));

    private static DateTime At(int day) => Start.AddDays(day).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc);

    private async Task<Guid> Create(string kind, decimal target, int? deadline = 180, Guid? exercise = null, int? reps = null, decimal? km = null, int? periods = null) =>
        (await new CreateGoal(UnitOfWork, Me, _query, _clock, CreateLogger<CreateGoal>()).Execute(
            new CreateGoalInput(kind, target, _clock.Today, deadline is { } d ? _clock.Today.AddDays(d) : null, exercise, reps, km, periods))).Id;

    private async Task<GoalData> Get(Guid id, int day)
    {
        _clock.Today = Start.AddDays(day);
        return (await All())!.Single(g => g.Id == id);
    }

    private async Task<IReadOnlyList<GoalData>?> All() =>
        (await new GetGoals(UnitOfWork, Me, _query, _clock, CreateLogger<GetGoals>()).Execute(new GetGoalsInput(_clock.Today))).Goals;

    [Fact]
    public async Task A_lift_goal_on_a_bodyweight_exercise_counts_the_total_load()
    {
        void PullUp(int day, decimal weight) => _query.Sets.Add(new TrainingSetData(Guid.NewGuid(), At(day), _squat.Id.Value, ExerciseType.Strength,
            null, 1, 0, new WeightData { Value = weight }, null, null, LoadKg: 80 + weight));
        PullUp(-3, -20);
        var id = await Create("Lift", 100, exercise: _squat.Id.Value, reps: 1);
        PullUp(5, 20);

        Assert.Equal((60m, 100.0, "Achieved"), await Get(id, 6) is var g ? (g.StartValue!.Value, g.Progress!.Current!.Value, g.Status) : default);
    }

    // ── "Squat 140 kg by June": a heavier top set moves it ──

    [Fact]
    public async Task A_heavier_top_set_updates_the_progress()
    {
        Lift(-3, 120, 3);
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        Assert.Equal((120m, 120.0, 0.0), (await Get(id, 0) is var g ? (g.StartValue!.Value, g.Progress!.Current!.Value, g.Progress.Done) : default));

        Lift(5, 130, 2);
        Lift(5, 150, 2, marker: SetMarker.WarmUp);
        Lift(7, 110, 8);
        var goal = await Get(id, 8);

        Assert.Equal((130.0, 0.5, "Active"), (goal.Progress!.Current!.Value, goal.Progress.Done, goal.Status));
    }

    [Fact]
    public async Task Reps_and_estimates_decide_what_counts()
    {
        var five = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 5);
        var e1rm = await Create("Lift", 140, exercise: _squat.Id.Value);
        Lift(1, 141, 4, 0);
        Lift(1, 275, 5, 2, unit: WeightUnit.Lbs);

        // 4 reps don't make 5; 275 lb is 124.74 kg, and 141 kg for 4 is an estimated 156 kg.
        Assert.Equal((124.74, "Active"), (await Get(five, 1) is var a ? (a.Progress!.Current!.Value, a.Status) : default));
        Assert.Equal("Achieved", (await Get(e1rm, 1)).Status);
    }

    [Theory]
    [InlineData(100, 1, 0, 100)]
    [InlineData(100, 5, 0, 114.58)]
    [InlineData(100, 3, 2, 114.58)]
    public void One_rep_max_is_the_frontends(double kg, int reps, int rir, double expected) => Assert.Equal(expected, OneRepMax.Estimate(kg, reps, rir)!.Value, 0.01);

    [Fact]
    public void One_rep_max_is_not_guessed_from_long_sets() => Assert.Null(OneRepMax.Estimate(60, 9, 2));

    // ── Reached: marked with the date of the data ──

    [Fact]
    public async Task Reaching_it_marks_it_with_the_day_of_the_data_however_late_anyone_looks()
    {
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        Lift(12, 142.5m, 2);
        Lift(20, 145, 1);

        var goal = await Get(id, 60);

        Assert.Equal(("Achieved", Start.AddDays(12), 1.0, true), (goal.Status, goal.AchievedOn!.Value, goal.Progress!.Done, goal.Announce));
        Assert.Null(goal.Progress.ProjectedOn);
        Assert.Single(DomainEventPublisher.PublishedEvents.OfType<GoalAchieved>());
        Assert.Equal("Achieved", (await Get(id, 300)).Status);
    }

    [Fact]
    public async Task It_is_announced_until_seen_and_never_with_the_notification_off()
    {
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        Lift(1, 140);
        _user.UpdatePreferences(new PreferenceChanges { GoalReachedNotification = false });
        Assert.False((await Get(id, 1)).Announce);
        _user.UpdatePreferences(new PreferenceChanges { GoalReachedNotification = true });
        Assert.True((await Get(id, 1)).Announce);

        await new MarkGoalSeen(UnitOfWork, Me).Execute(new MarkGoalSeenInput(id));

        Assert.False((await Get(id, 1)).Announce);
    }

    [Fact]
    public async Task A_typo_taken_back_opens_it_again()
    {
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        Lift(1, 1400);
        Assert.Equal("Achieved", (await Get(id, 1)).Status);
        _query.Sets.Clear();
        Assert.Equal(("Active", null), (await Get(id, 1) is var g ? (g.Status, g.AchievedOn) : default));
    }

    // ── Body weight: trend and projected date ──

    private async Task<Guid> LosingWeight(decimal target = 75m, decimal perDay = 0.1m)
    {
        for (var d = -20; d <= 0; d++) await Weigh(d, 80m - perDay * d);
        var id = await Create("BodyWeight", target);
        for (var d = 1; d <= 20; d++) await Weigh(d, 80m - perDay * d);
        return id;
    }

    [Fact]
    public async Task A_weight_goal_has_a_trend_line_and_a_projected_date()
    {
        var goal = await Get(await LosingWeight(), 20);

        Assert.Equal((80m, 78.0, 0.4, true), (goal.StartValue!.Value, goal.Progress!.Current!.Value, goal.Progress.Done, goal.LowerIsBetter));
        Assert.Equal(-0.7, goal.Progress.RatePerWeek!.Value, 0.001);
        Assert.Equal(41, goal.Progress.Points.Count);
        Assert.All(goal.Progress.Points, p => Assert.NotNull(p.Trend));
        // 78 kg today, 75 at 0.1 a day: 30 days. The trend itself still reads 78.9 and would say 39.
        Assert.InRange(goal.Progress.ProjectedOn!.Value.DayNumber - Start.AddDays(20).DayNumber, 29, 32);
    }

    // ── Lifts: a range of dates, from the same projection as Insights (#92) ──

    /// <summary>Twice a week for 12 weeks, ending today.</summary>
    private async Task<GoalData> LiftGoal(decimal target, Func<int, double> kg)
    {
        for (var i = 0; i < 24; i++) Lift(-(23 - i) * 7 / 2, (decimal)(kg(i) + (i % 3 - 1) * 0.5));
        return await Get(await Create("Lift", target, exercise: _squat.Id.Value), 0);
    }

    [Fact]
    public async Task A_rising_lift_gets_a_range_of_dates()
    {
        var p = (await LiftGoal(128, i => 100 + i)).Progress!;

        Assert.Equal("OnTrend", p.Eta!.Outlook);
        Assert.True(Start <= p.Eta.From && p.Eta.From < p.ProjectedOn && p.ProjectedOn < p.Eta.To);
        Assert.True(p.Eta.To <= Start.AddDays(84));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-0.5)]
    public async Task A_flat_or_falling_lift_is_not_on_trend(double perSession)
    {
        var p = (await LiftGoal(128, i => 100 + perSession * i)).Progress!;
        Assert.Equal((new GoalEtaData("NotOnTrend", null, null), null), (p.Eta, p.ProjectedOn));
    }

    [Fact]
    public async Task Light_weeks_with_an_injury_dont_move_a_lifts_date_and_a_record_then_still_counts()
    {
        // The last three weeks light: no trend left to speak of, unless they're left out.
        var goal = await LiftGoal(128, i => i >= 18 ? 60 : 100 + i);
        Assert.NotEqual("OnTrend", goal.Progress!.Eta?.Outlook);

        await InjuryRepository.Save(Injury.Create(_user.Id, InjuryArea.Knee, null, Start.AddDays(-21), null, [InjuryExercise.Create(_squat.Id.Value, avoid: true)]));
        Assert.Equal("OnTrend", (await Get(goal.Id, 0)).Progress!.Eta!.Outlook);

        Lift(0, 130);
        Assert.Equal(Start, (await Get(goal.Id, 0)).AchievedOn);
    }

    [Fact]
    public async Task More_than_twelve_weeks_ahead_is_not_dated()
    {
        var p = (await LiftGoal(200, i => 100 + i)).Progress!;
        Assert.Equal((new GoalEtaData("Later", null, null), null), (p.Eta, p.ProjectedOn));
    }

    [Fact]
    public async Task Goals_have_no_dates_with_Predictions_off()
    {
        _user.UpdatePreferences(new PreferenceChanges { Predictions = false });
        var lift = (await LiftGoal(128, i => 100 + i)).Progress!;
        Assert.Equal((null, null), (lift.Eta, lift.ProjectedOn));
        Assert.Null((await Get(await LosingWeight(), 20)).Progress!.ProjectedOn);
        _user.UpdatePreferences(new PreferenceChanges { Predictions = true });
        Assert.NotNull((await Get((await All())!.Single(g => g.Kind == "BodyWeight").Id, 20)).Progress!.ProjectedOn);
    }

    [Fact]
    public async Task There_is_no_date_when_it_moves_away_or_there_is_too_little_to_go_by()
    {
        Assert.Null((await Get(await LosingWeight(85m), 20)).Progress!.ProjectedOn);
        Assert.Null((await Get(await LosingWeight(), 20) is var g ? await Get(g.Id, 100) : null!).Progress!.RatePerWeek);
    }

    [Fact]
    public async Task Body_fat_goes_by_its_own_readings()
    {
        await Weigh(-10, 80, 20);
        await Weigh(-1, 80);
        var id = await Create("BodyFat", 15);
        await Weigh(30, 78, 14.9m);
        Assert.Equal(("Achieved", Start.AddDays(30)), (await Get(id, 31) is var g ? (g.Status, g.AchievedOn!.Value) : default));
    }

    [Fact]
    public async Task A_weight_goal_needs_a_weigh_in() =>
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("BodyWeight", 75));

    // ── Missed: extend or archive ──

    [Fact]
    public async Task A_passed_deadline_shows_missed_and_extending_it_counts_what_came_later()
    {
        var id = await Create("Lift", 140, deadline: 30, exercise: _squat.Id.Value, reps: 1);
        Lift(35, 140);
        var goal = await Get(id, 40);
        Assert.Equal(("Missed", null), (goal.Status, goal.AchievedOn));

        await new ExtendGoal(UnitOfWork, Me, _clock).Execute(new ExtendGoalInput(id, Start.AddDays(60), Start.AddDays(40)));

        Assert.Equal(("Achieved", Start.AddDays(35)), (await Get(id, 40) is var g ? (g.Status, g.AchievedOn!.Value) : default));
    }

    [Fact]
    public async Task A_missed_goal_can_be_archived_and_deleted()
    {
        var id = await Create("Lift", 140, deadline: 30, exercise: _squat.Id.Value, reps: 1);
        _clock.Today = Start.AddDays(40);
        await new ArchiveGoal(UnitOfWork, Me, _clock).Execute(new ArchiveGoalInput(id));
        Lift(5, 150);
        Assert.Equal(("Archived", null), (await Get(id, 40) is var g ? (g.Status, g.Progress) : default));

        await new DeleteGoal(UnitOfWork, Me).Execute(new DeleteGoalInput(id));
        Assert.Empty((await All())!);
    }

    [Fact]
    public async Task Data_from_before_the_deadline_counts_after_it()
    {
        var id = await Create("Lift", 140, deadline: 30, exercise: _squat.Id.Value, reps: 1);
        Assert.Equal("Missed", (await Get(id, 31)).Status);
        Lift(29, 140);
        Assert.Equal("Achieved", (await Get(id, 31)).Status);
    }

    // ── Cardio time, frequency, distance ──

    [Fact]
    public async Task A_time_over_a_distance_goes_by_pace_and_lower_is_better()
    {
        Run(-5, 10, 60);
        var id = await Create("CardioTime", 50 * 60, exercise: _run.Id.Value, km: 10);
        Run(1, 5, 20);
        Run(2, 12, 66);
        Assert.Equal((3600m, 3300.0, 0.5), (await Get(id, 3) is var g ? (g.StartValue!.Value, g.Progress!.Current!.Value, g.Progress.Done) : default));
        Run(4, 9.95m, 49);
        Assert.Equal(Start.AddDays(4), (await Get(id, 5)).AchievedOn);
    }

    [Fact]
    public async Task Sessions_a_week_have_to_be_kept_up_week_after_week()
    {
        var id = await Create("Frequency", 2, periods: 2);
        // This week (Monday the 7th is day -3) counts whole.
        Run(-2, 5, 30);
        Assert.Equal((1.0, 0.25, 0), (await Get(id, 0) is var a ? (a.Progress!.Current!.Value, a.Progress.Done, a.Progress.PeriodsDone!.Value) : default));
        Run(1, 5, 30);
        Assert.Equal((2.0, 0.5, 1), (await Get(id, 1) is var b ? (b.Progress!.Current!.Value, b.Progress.Done, b.Progress.PeriodsDone!.Value) : default));

        // One session the next week: back to nothing.
        Run(5, 5, 30);
        Assert.Equal(1, (await Get(id, 10)).Progress!.PeriodsDone);
        Assert.Equal(0, (await Get(id, 11)).Progress!.PeriodsDone);

        foreach (var d in new[] { 11, 12, 18, 19 }) Run(d, 5, 30);
        Assert.Equal(("Achieved", Start.AddDays(19)), (await Get(id, 19) is var c ? (c.Status, c.AchievedOn!.Value) : default));
    }

    [Fact]
    public async Task A_week_missed_while_sick_keeps_the_streak_without_adding_to_it()
    {
        var id = await Create("Frequency", 2, periods: 2);
        Run(-2, 5, 30);
        Run(1, 5, 30);
        Run(5, 5, 30);
        Assert.Equal(0, (await Get(id, 11)).Progress!.PeriodsDone);

        await SickPeriodRepository.Save(SickPeriod.Create(_user.Id, Start.AddDays(7), Start.AddDays(8)));
        Assert.Equal(1, (await Get(id, 11)).Progress!.PeriodsDone);

        // Switched off, it's as if there were no sick days.
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        Assert.Equal(0, (await Get(id, 11)).Progress!.PeriodsDone);
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = true });

        foreach (var d in new[] { 11, 12 }) Run(d, 5, 30);
        Assert.Equal(("Achieved", Start.AddDays(12)), (await Get(id, 12) is var c ? (c.Status, c.AchievedOn!.Value) : default));
    }

    [Fact]
    public async Task A_week_met_while_sick_counts_like_any_other()
    {
        var id = await Create("Frequency", 2, periods: 3);
        foreach (var d in new[] { -2, 1, 5, 6 }) Run(d, 5, 30);
        await SickPeriodRepository.Save(SickPeriod.Create(_user.Id, Start.AddDays(8), Start.AddDays(8)));
        Assert.Equal(2, (await Get(id, 11)).Progress!.PeriodsDone);
    }

    [Fact]
    public async Task Kilometres_a_month_add_up_and_are_projected_from_a_usual_month()
    {
        foreach (var month in new[] { 8, 9, 10, 11 }) Run(new DateOnly(2026, month, 5).DayNumber - Start.DayNumber, 110, 600);
        var id = await Create("Distance", 100, exercise: _run.Id.Value);
        Run(1, 40, 240);
        var goal = await Get(id, 2);
        Assert.Equal((40.0, 0.4, new DateOnly(2026, 12, 31)), (goal.Progress!.Current!.Value, goal.Progress.Done, goal.Progress.ProjectedOn!.Value));
        Assert.Equal(GoalMath.ChartPeriods, goal.Progress.Points.Count);

        Run(10, 37.3m, 200);
        _query.Sets.Add(_query.Sets[^1] with { WorkoutId = Guid.NewGuid(), LoggedAt = At(11), Distance = new DistanceData { Value = 15, Unit = DistanceUnit.Miles } });
        Assert.Equal(Start.AddDays(11), (await Get(id, 12)).AchievedOn);
    }

    // ── Switched off ──

    [Fact]
    public async Task Switched_off_it_does_nothing_and_keeps_the_goals()
    {
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        Lift(1, 140);
        _clock.Today = Start.AddDays(1);
        _user.UpdatePreferences(new PreferenceChanges { GoalsModule = false });
        var calls = _query.Calls;

        Assert.Null(await All());
        Assert.Equal(calls, _query.Calls);
        Assert.Null((await GoalRepository.ForUser(_user.Id)).Single().AchievedOn);
        await Assert.ThrowsAsync<GoalsModuleOffException>(() => Create("Frequency", 3));
        await Assert.ThrowsAsync<GoalsModuleOffException>(() => new DeleteGoal(UnitOfWork, Me).Execute(new DeleteGoalInput(id)));

        _user.UpdatePreferences(new PreferenceChanges { GoalsModule = true });
        Assert.Equal("Achieved", (await Get(id, 1)).Status);
    }

    // ── What can't be ──

    [Fact]
    public async Task Other_peoples_goals_are_not_found()
    {
        var id = await Create("Frequency", 3);
        var bob = User.Create("bob@example.com", "bob", "hash", "Bob", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(bob);
        await Assert.ThrowsAsync<GoalNotFoundException>(() => new DeleteGoal(UnitOfWork, StubCurrentUser.With(bob.Id)).Execute(new DeleteGoalInput(id)));
    }

    [Fact]
    public async Task A_goal_that_makes_no_sense_is_refused()
    {
        Lift(-1, 150);
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("Lift", 140, exercise: _squat.Id.Value, reps: 1));
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("Lift", 140, exercise: _run.Id.Value));
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("CardioTime", 3000, exercise: _squat.Id.Value, km: 10));
        await Assert.ThrowsAsync<ExerciseNotFoundException>(() => Create("Lift", 140, exercise: Guid.NewGuid()));
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("2", 140));
        await Assert.ThrowsAsync<InvalidGoalException>(() => Create("Frequency", 3, deadline: 0));
    }

    // ── Everyday activity (#392): a ride to school adds to a distance goal, never to a lift or a pace ──
    [Fact]
    public async Task Everyday_distance_counts_towards_a_distance_goal()
    {
        var id = await Create("Distance", 20, deadline: null, exercise: _run.Id.Value, periods: 1);
        Run(0, 5, 30);
        _query.Everyday.Add(new TrainingSetData(Guid.NewGuid(), At(0), _run.Id.Value, ExerciseType.Cardio, null, null, null, null, new DistanceData { Value = 3 }, TimeSpan.FromMinutes(12)));

        Assert.Equal(8, (await Get(id, 0)).Progress!.Current);
    }

    [Fact]
    public async Task Everyday_sets_never_move_a_lift_goal()
    {
        Lift(-3, 100);
        var id = await Create("Lift", 140, exercise: _squat.Id.Value, reps: 1);
        _query.Everyday.Add(new TrainingSetData(Guid.NewGuid(), At(1), _squat.Id.Value, ExerciseType.Strength, null, 1, 0, new WeightData { Value = 150 }, null, null));

        Assert.Equal(100, (await Get(id, 2)).Progress!.Current);
    }
}
