using Bloom.Domain.Exercises;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.DomainEvents;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Goals;

public sealed class GoalTests
{
    private static readonly DateOnly Start = new(2026, 12, 10);
    private static readonly UserId User = EntityId.New<UserId>();
    private static readonly ExerciseId Squat = EntityId.New<ExerciseId>();

    private static Goal Weight(decimal? start = 80m, decimal target = 75m, DateOnly? deadline = null) =>
        Goal.Create(User, GoalTarget.Create(GoalKind.BodyWeight, target), Start, start, deadline);

    [Fact]
    public void Reaching_it_is_dated_and_raised_once()
    {
        var goal = Weight();

        Assert.True(goal.SetReached(Start.AddDays(30)));
        Assert.False(goal.SetReached(Start.AddDays(30)));
        Assert.True(goal.SetReached(Start.AddDays(29)));

        Assert.Equal((GoalStatus.Achieved, Start.AddDays(29)), (goal.StatusOn(Start.AddDays(40)), goal.AchievedOn!.Value));
        Assert.Equal(Start.AddDays(30), Assert.IsType<GoalAchieved>(Assert.Single(goal.DomainEvents)).AchievedOn);
    }

    [Fact]
    public void Data_that_turned_out_wrong_opens_it_again_and_it_can_be_announced_again()
    {
        var goal = Weight();
        goal.SetReached(Start);
        goal.MarkAchievementSeen();

        goal.SetReached(null);

        Assert.Equal((GoalStatus.Active, false), (goal.StatusOn(Start), goal.AchievementSeen));
    }

    [Fact]
    public void A_passed_deadline_is_missed_until_it_is_extended()
    {
        var goal = Weight(deadline: Start.AddDays(10));
        Assert.Equal(GoalStatus.Active, goal.StatusOn(Start.AddDays(10)));
        var today = Start.AddDays(11);
        Assert.Equal(GoalStatus.Missed, goal.StatusOn(today));

        Assert.Throws<ArgumentException>(() => goal.Extend(today, today));
        goal.Extend(today.AddDays(1), today);

        Assert.Equal(GoalStatus.Active, goal.StatusOn(today));
    }

    [Fact]
    public void An_archived_goal_is_left_as_it_is()
    {
        var goal = Weight(deadline: Start.AddDays(10));
        goal.Archive(DateTime.UtcNow);

        Assert.False(goal.SetReached(Start));
        Assert.Equal(GoalStatus.Archived, goal.StatusOn(Start.AddDays(50)));
        Assert.Throws<ArgumentException>(() => goal.Extend(Start.AddDays(90), Start));
    }

    [Theory]
    [InlineData(80, 75, true)]
    [InlineData(80, 85, false)]
    public void Body_weight_goes_either_way(int start, int target, bool lower)
    {
        var goal = Weight(start, target);
        Assert.Equal(lower, goal.LowerIsBetter);
        Assert.True(goal.IsMetBy(target));
        Assert.False(goal.IsMetBy(start));
    }

    [Fact]
    public void What_is_there_already_or_makes_no_sense_is_refused()
    {
        Assert.Throws<ArgumentException>(() => Weight(75m, 75m));
        Assert.Throws<ArgumentException>(() => Goal.Create(User, GoalTarget.Create(GoalKind.Lift, 100, Squat, 1), Start, 110m));
        Assert.Throws<ArgumentException>(() => Goal.Create(User, GoalTarget.Create(GoalKind.CardioTime, 3000, Squat, distanceKm: 10), Start, 2900m));
        Assert.Throws<ArgumentException>(() => Weight(deadline: Start));
        Assert.Throws<ArgumentException>(() => Weight(deadline: Start.AddYears(11)));
    }

    [Fact]
    public void A_target_needs_what_its_kind_needs()
    {
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.Lift, 140));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.Lift, 140, Squat, 0));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.CardioTime, 3000, Squat));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.Frequency, 3.5m));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.Frequency, 3, periods: 0));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create(GoalKind.BodyWeight, 5));
        Assert.Throws<ArgumentException>(() => GoalTarget.Create((GoalKind)99, 5));
    }

    [Fact]
    public void A_target_drops_what_its_kind_does_not_use()
    {
        var target = GoalTarget.Create(GoalKind.BodyWeight, 75, Squat, 5, 10, 4);
        Assert.Equal((null, null, null, null), (target.ExerciseId, target.Reps, target.DistanceKm, target.Periods));
        Assert.Equal(1, GoalTarget.Create(GoalKind.Distance, 100).Periods);
    }
}
