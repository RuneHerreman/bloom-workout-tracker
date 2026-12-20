using Bloom.Application.Contracts;
using Bloom.Application.SessionPlans;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Xunit;

namespace UnitTests.Application.SessionPlans;

public class WeightStepTests
{
    private static readonly DateOnly Today = new(2026, 6, 1);
    private static readonly Guid Exercise = Guid.NewGuid();

    [Theory]
    [InlineData(2.0, new[] { 10.0, 12.0, 14.0 })]
    [InlineData(5.0, new[] { 100.0, 110.0, 120.0 })]
    [InlineData(2.0, new[] { 24.0, 26.0, 30.0 })]
    [InlineData(2.0, new[] { 12.0, 14.0, 16.0, 17.5 })]
    [InlineData(5.0, new[] { 60.0, 65.0 })]
    public void Learns_the_largest_step_most_weights_are_a_multiple_of(double step, double[] logged) =>
        Assert.Equal(step, SessionPlanner.LearnStep(logged, "kg"));

    [Fact]
    public void One_distinct_weight_says_nothing() => Assert.Null(SessionPlanner.LearnStep([20, 20], "kg"));

    [Fact]
    public void Only_the_last_five_sessions_count()
    {
        var sets = Enumerable.Range(0, 20).Select(i =>
        {
            var kg = i < 5 ? 20 + 2 * i : 20 + 2.5m * (i % 5);
            return new TrainingSetData(Guid.NewGuid(), new DateTime(2026, 5, 30).AddDays(-i), Exercise, ExerciseType.Strength,
                null, 8, 2, new WeightData { Value = kg, Unit = WeightUnit.Kg }, null, null);
        });
        var past = GetSessionPlan.Past(sets)!;
        Assert.Equal(2, SessionPlanner.LearnStep(past.RecentWeights, past.Unit));
    }

    [Fact]
    public void Rounds_down_to_the_learned_step()
    {
        var plan = Plan(123, [100, 110, 120]);
        Assert.Equal(120, plan.Sets[0].Weight);
        Assert.Equal(5, plan.WeightStep);
    }

    [Fact]
    public void Without_two_weights_it_rounds_to_the_plate_step() => Assert.Equal(22.5m, Plan(23.9, [20]).Sets[0].Weight);

    [Fact]
    public void A_chosen_step_wins_over_the_learned_one()
    {
        var plan = Plan(123, [10, 12, 14], chosen: 5);
        Assert.Equal(120, plan.Sets[0].Weight);
        Assert.Equal(2, plan.LearnedWeightStep);
        Assert.Equal(5, plan.ChosenWeightStep);
    }

    [Theory]
    [InlineData(25, 5, 2.5, 22.5)]   // at least one step lighter
    [InlineData(27.4, 5, 2.5, 22.5)] // under the top set as loaded (25), not the maths
    [InlineData(15, 10, 5, 15)]      // one step is a third: stay at the top set
    [InlineData(8, 40, 5, 5)]        // never to nothing
    public void A_back_off_is_a_step_lighter_unless_the_step_is_coarse(double top, int percent, double step, double expected)
    {
        var plan = Plan(top, [], chosen: step, backOff: percent);
        Assert.Equal((decimal)expected, plan.Sets[1].Weight);
    }

    [Theory]
    [InlineData(87.3, 5)]
    [InlineData(87.6, 7.5)]
    public void On_a_bodyweight_exercise_the_added_weight_is_rounded(double total, double added) =>
        Assert.Equal((decimal)added, Plan(total, [], own: 80).Sets[0].Weight);

    [Fact]
    public void Nothing_is_worked_out_with_suggestions_off()
    {
        var plan = Plan(100, [10, 12], weights: false);
        Assert.Null(plan.WeightStep);
        Assert.Null(plan.LearnedWeightStep);
    }

    [Fact]
    public void Only_known_steps_are_stored() =>
        Assert.Throws<ArgumentException>(() => UserPreferences.Default.Apply(
            new PreferenceChanges { ExerciseWeightSteps = new Dictionary<Guid, double> { [Exercise] = 3 } }));

    /// <summary>Two sets of one rep, so the one rep max is the first set's weight.</summary>
    private static PlannedExercisePlan Plan(double max, double[] logged, double? chosen = null, int backOff = 5, double? own = null, bool weights = true)
    {
        var past = new ExercisePast("kg", [[new StrengthSet(Today.AddDays(-2), max, 1, 0)]], own, Calibration.None, logged);
        IReadOnlyList<PlannedSetData> sets =
        [
            new() { Type = ExerciseType.Strength, Order = 1, Reps = 1, Rir = 0 },
            new() { Type = ExerciseType.Strength, Order = 2, Reps = 1, Rir = 0 },
        ];
        var settings = new PlanSettings(weights, LoadStyle.TopSetBackOff, backOff, WarmUpSets.Off,
            chosen is { } c ? new Dictionary<Guid, double> { [Exercise] = c } : null);
        return SessionPlanner.Exercise(new TemplateExerciseData { ExerciseId = Exercise, Order = 1 }, "Curl", sets, past, settings,
            SessionEasing.None, Today);
    }
}
