using Bloom.Application.Contracts;
using Bloom.Application.Nutrition;
using Bloom.Domain.Users;

namespace UnitTests.Application.Nutrition;

/// <summary>The maths of a day's burn and a week's verdict (#260).</summary>
public sealed class EnergyBurnTests
{
    private static readonly BurnPerson Person = new(80, 36, Sex.Male);
    private const double Resting = 1750;

    private static EnergyWorkoutData Run(double minutes, double? heartRate = null) =>
        new(Guid.NewGuid(), DateTime.UtcNow, 0, [new EnergyCardioData("Outdoor Run", minutes * 60, null, heartRate)], null, null);

    private static WorkoutBurn Burn(EnergyWorkoutData w) => EnergyBurn.Workout(w, Person, Resting, 3);

    [Fact]
    public void Without_heart_rate_type_duration_and_weight_are_used_and_it_is_an_estimate()
    {
        var run = Burn(Run(30));

        Assert.Equal((9.8 - 1) * 80 * 0.5, run.Kcal, 3);
        Assert.True(run.Estimated);
    }

    [Fact]
    public void Heart_rate_uses_keytel_above_resting()
    {
        var run = Burn(Run(30, 150));

        var gross = (-55.0969 + 0.6309 * 150 + 0.1988 * 80 + 0.2017 * 36) / 4.184;
        Assert.Equal((gross - Resting / 1440) * 30, run.Kcal, 3);
        Assert.False(run.Estimated);
    }

    [Fact]
    public void Strength_sets_count_their_minutes_and_a_recording_times_the_whole_session()
    {
        var lift = new EnergyWorkoutData(Guid.NewGuid(), DateTime.UtcNow, 20, [], null, null);
        Assert.Equal(2.5 * 80 * 1, Burn(lift).Kcal, 3); // 20 sets × 3 min

        Assert.Equal(2.5 * 80 * 0.5, Burn(lift with { RecordedSeconds = 1800 }).Kcal, 3);
    }

    [Fact]
    public void A_runs_steps_are_counted_once()
    {
        var run = Burn(Run(30));

        var (kcal, estimated) = EnergyBurn.Activity(null, 10_000, [run], 80);

        Assert.Equal((10_000 - 30 * 160) * 0.0004 * 80 + run.Kcal, kcal, 3);
        Assert.True(estimated);
    }

    [Fact]
    public void Wearable_active_calories_already_hold_the_workouts()
    {
        var (kcal, estimated) = EnergyBurn.Activity(600, 10_000, [Burn(Run(30))], 80);

        Assert.Equal(600, kcal);
        Assert.False(estimated);
    }

    [Fact]
    public void A_day_is_resting_plus_digestion_plus_activity()
    {
        Assert.Equal(1750 + 300 + 250, EnergyBurn.Day(1750, 300, 2500), 3);
        Assert.Equal(1800 / 0.9, EnergyBurn.Day(1500, 300, null), 3);
    }

    [Theory]
    [InlineData(-101, EnergyVerdict.Deficit)]
    [InlineData(-100, EnergyVerdict.Maintenance)]
    [InlineData(100, EnergyVerdict.Maintenance)]
    [InlineData(101, EnergyVerdict.Surplus)]
    public void The_verdict_follows_the_average_balance(double balance, EnergyVerdict verdict) =>
        Assert.Equal(verdict, EnergyBurn.Verdict([balance, balance, balance, balance]));

    [Fact]
    public void Under_four_days_there_is_no_verdict() => Assert.Null(EnergyBurn.Verdict([-500, -500, -500]));

    [Theory]
    [InlineData("Outdoor Run", ActivityKind.Running)]
    [InlineData("Treadmill Walking", ActivityKind.Walking)]
    [InlineData("Road Cycling", ActivityKind.Cycling)]
    [InlineData("Rowing Machine", ActivityKind.Rowing)]
    [InlineData("Jump Rope", ActivityKind.Other)]
    public void The_exercise_name_gives_the_activity(string name, ActivityKind kind) => Assert.Equal(kind, EnergyBurn.KindOf(name));
}
