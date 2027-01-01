using Bloom.Application.Contracts;
using Bloom.Application.Programs;
using Bloom.Application.SessionPlans;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace UnitTests.Application.SessionPlans;

/// <summary>What a day of a plan built towards a race changes about its template: how far it goes, and the sets for the legs.</summary>
public sealed class ProgramDayPlanTests
{
    private static readonly Guid LongRun = Guid.NewGuid();
    private static readonly ProgramWeekData Week = new(null, 0, 0, false, 30, [new ProgramDistanceData("Sunday", 15)]);
    private static readonly ProgramDayData Sunday = new("Sunday", LongRun, true, false);

    private static PlannedSetData Run(double? km, int? minutes, SetMarker? marker = null) => new()
    {
        Type = ExerciseType.Cardio,
        Marker = marker,
        Distance = km is { } d ? new PlannedDistanceData { Value = (decimal)d, Unit = PlannedDistanceUnit.Km } : null,
        Duration = minutes is { } m ? TimeSpan.FromMinutes(m) : null,
    };

    [Fact]
    public void A_run_goes_as_far_as_the_week_asks_in_the_same_pace()
    {
        var set = Assert.Single(SessionPlanner.ApplyDay([Run(10, 60)], Sunday, Week, false));
        Assert.Equal(15, set.Distance!.Value);
        Assert.Equal(TimeSpan.FromMinutes(90), set.Duration);
    }

    [Fact]
    public void Intervals_get_fewer_repeats_in_a_light_week_and_more_in_a_big_one()
    {
        PlannedSetData[] intervals = [Run(2, null, SetMarker.WarmUp),
            .. Enumerable.Range(0, 5).SelectMany(_ => new[] { Run(0.6, null), Run(0.2, null, SetMarker.Recovery) }), Run(1, null, SetMarker.CoolDown)];
        IReadOnlyList<PlannedSetData> At(decimal km) => SessionPlanner.ApplyDay(intervals, Sunday, Week with { Distances = [new("Sunday", km)] }, false);

        Assert.Equal(3, At(3.5m).Count(s => s.Marker is null));
        Assert.Equal(1, At(3.5m)[0].Distance!.Value);
        Assert.Equal(7, At(10).Count(s => s.Marker is null));
        Assert.All(At(10).Where(s => s.Marker is null), s => Assert.Equal(0.6m, s.Distance!.Value));
    }

    [Fact]
    public void Intervals_by_time_and_days_without_a_distance_stay_as_they_are()
    {
        PlannedSetData[] intervals = [Run(null, 12, SetMarker.WarmUp), Run(null, 5), Run(null, 5)];
        Assert.Equal(intervals, SessionPlanner.ApplyDay(intervals, Sunday, Week, false));
        PlannedSetData[] easy = [Run(6, null)];
        Assert.Equal(easy, SessionPlanner.ApplyDay(easy, Sunday with { Weekday = "Tuesday" }, Week, false));
    }

    [Fact]
    public void Lighter_legs_drops_a_third_of_the_leg_sets_only()
    {
        PlannedSetData Lift(SetMarker? marker = null) => new() { Type = ExerciseType.Strength, Reps = 5, Marker = marker };
        PlannedSetData[] sets = [Lift(SetMarker.WarmUp), Lift(), Lift(), Lift()];
        var day = Sunday with { LighterLegs = true };
        Assert.Equal(3, SessionPlanner.ApplyDay(sets, day, Week, true).Count);
        Assert.Equal(4, SessionPlanner.ApplyDay(sets, day, Week, false).Count);
    }

    [Fact]
    public void A_moved_session_keeps_the_distance_of_its_own_day()
    {
        var saturday = new DateOnly(2027, 1, 9);
        var program = new ProgramData(Guid.NewGuid(), "Half", [new ProgramDayData("Tuesday", LongRun, false, false), Sunday], [Week],
            [new ProgramChangeData(saturday.AddDays(1), saturday)], [], [], new DateOnly(2027, 1, 4), false, null, null);
        Assert.Equal("Sunday", SessionPlanner.DayOf(program, LongRun, saturday)!.Weekday);
        Assert.Equal("Tuesday", SessionPlanner.DayOf(program, LongRun, new DateOnly(2027, 1, 5))!.Weekday);
    }
}
