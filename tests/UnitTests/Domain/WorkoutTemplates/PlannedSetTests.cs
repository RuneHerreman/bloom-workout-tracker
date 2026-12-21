using System.Reflection;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace UnitTests.Domain.WorkoutTemplates;

public sealed class PlannedSetTests
{
    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, true)]
    [InlineData(10, true)]
    [InlineData(11, false)]
    public void Target_rir_is_optional_and_between_0_and_10(int rir, bool valid)
    {
        Assert.Null(PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 5).Rir);
        if (valid) Assert.Equal(rir, PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 5, rir).Rir);
        else Assert.Throws<ArgumentException>(() => PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 5, rir));
    }

    [Fact]
    public void CreateCardio_WithValidInput_ShouldSetCardioFields()
    {
        PlannedSet set = PlannedSet.CreateCardio(0, TimeSpan.FromMinutes(20), 5m, PlannedDistanceUnit.Km);

        Assert.Equal(ExerciseType.Cardio, set.Type);
        Assert.Equal(0, set.Order);
        Assert.NotNull(set.Duration);
        Assert.NotNull(set.Distance);
        Assert.Null(set.Reps);
    }

    [Fact]
    public void CreateStrengthLike_WithStrengthType_ShouldSetReps()
    {
        PlannedSet set = PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 10);

        Assert.Equal(ExerciseType.Strength, set.Type);
        Assert.NotNull(set.Reps);
        Assert.Null(set.Duration);
        Assert.Null(set.Distance);
    }

    [Fact]
    public void CreateStrengthLike_WithPlyometricType_ShouldSetReps()
    {
        PlannedSet set = PlannedSet.CreateStrengthLike(ExerciseType.Plyometric, 1, 6);

        Assert.Equal(ExerciseType.Plyometric, set.Type);
        Assert.NotNull(set.Reps);
    }

    [Fact]
    public void CreateStrengthLike_WithCardioType_ShouldThrow()
    {
        Assert.Throws<ArgumentOutOfRangeException>(
            () => PlannedSet.CreateStrengthLike(ExerciseType.Cardio, 0, 10));
    }

    [Fact]
    public void CreateCardio_WithNegativeOrder_ShouldThrow()
    {
        Assert.Throws<ArgumentException>(
            () => PlannedSet.CreateCardio(-1, TimeSpan.FromMinutes(10), 1m, PlannedDistanceUnit.Km));
    }

    [Fact]
    public void ValidateState_WithUnsupportedType_ShouldThrow()
    {
        PlannedSet set = PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 5);
        FieldInfo field = typeof(PlannedSet).GetField("<Type>k__BackingField",
            BindingFlags.NonPublic | BindingFlags.Instance)!;
        field.SetValue(set, (ExerciseType)999);

        Assert.Throws<ArgumentOutOfRangeException>(() => set.ValidateState());
    }

    [Theory]
    [InlineData(CardioTargetKind.Pace, 29, false)]
    [InlineData(CardioTargetKind.Pace, 300, true)]
    [InlineData(CardioTargetKind.Pace, 3601, false)]
    [InlineData(CardioTargetKind.HeartRateZone, 0, false)]
    [InlineData(CardioTargetKind.HeartRateZone, 2, true)]
    [InlineData(CardioTargetKind.HeartRateZone, 6, false)]
    public void A_cardio_set_aims_for_a_pace_or_a_zone(CardioTargetKind kind, int value, bool valid)
    {
        if (!valid) { Assert.Throws<ArgumentException>(() => CardioTarget.Create(kind, value)); return; }
        var set = PlannedSet.CreateCardio(0, TimeSpan.FromMinutes(4), 1m, PlannedDistanceUnit.Km, target: CardioTarget.Create(kind, value));
        Assert.Equal(kind, set.Target!.Kind);
        Assert.Equal(value, set.Target.Value);
    }

    [Fact]
    public void Recovery_and_cool_down_are_cardio_markers_drop_set_and_failure_strength()
    {
        Assert.Equal(SetMarker.Recovery, PlannedSet.CreateCardio(0, TimeSpan.FromMinutes(2), 0.4m, PlannedDistanceUnit.Km, SetMarker.Recovery).Marker);
        Assert.Equal(SetMarker.CoolDown, PlannedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, PlannedDistanceUnit.Km, SetMarker.CoolDown).Marker);
        Assert.Throws<ArgumentException>(() => PlannedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, PlannedDistanceUnit.Km, SetMarker.DropSet));
        Assert.Throws<ArgumentException>(() => PlannedSet.CreateStrengthLike(ExerciseType.Strength, 0, 5, marker: SetMarker.Recovery));
        Assert.Throws<ArgumentException>(() => LoggedSet.CreateStrength(0, 5, 60m, WeightUnit.Kg, null, SetMarker.CoolDown));
    }
}
