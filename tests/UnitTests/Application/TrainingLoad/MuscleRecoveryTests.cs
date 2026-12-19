using Bloom.Application.Contracts;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users.ValueObjects;

namespace UnitTests.Application.TrainingLoad;

public sealed class MuscleRecoveryTests
{
    private static readonly Guid Curl = Guid.NewGuid(), Squat = Guid.NewGuid(), Bench = Guid.NewGuid(), LegExtension = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 1, 18, 0, 0, DateTimeKind.Utc);

    private static readonly Dictionary<Guid, IReadOnlyList<TargetMuscleData>> Muscles = new()
    {
        [Curl] = [new("Biceps", true)],
        [Squat] = [new("Quads", true), new("Glutes"), new("Adductors")],
        [Bench] = [new("Chest", true), new("Triceps"), new("Front delts")],
        [LegExtension] = [new("Quads", true)],
    };

    private static TrainingSetData Set(Guid exercise, int? rir, Guid? workout = null, DateTime? at = null, SetMarker? marker = null) =>
        new(workout ?? Guid.Empty, at ?? Start, exercise, ExerciseType.Strength, marker, 8, rir, null, null, null);

    private static IEnumerable<TrainingSetData> Sets(Guid exercise, int count, int? rir, Guid? workout = null, DateTime? at = null) =>
        Enumerable.Range(0, count).Select(_ => Set(exercise, rir, workout, at));

    [Fact]
    public void Two_light_sets_of_curls_rest_the_biceps_after_36_hours()
    {
        var rested = MuscleRecovery.RestedAt(Sets(Curl, 2, 3), Muscles, RecoverySpeed.Normal);

        Assert.Equal(Start.AddHours(36), rested["Biceps"]);
        Assert.Equal(Start.AddHours(36), rested["Arms"]);
    }

    [Fact]
    public void Six_sets_of_squats_near_failure_rest_the_quads_after_60_hours_capped()
    {
        var work = MuscleRecovery.SessionWork(Sets(Squat, 6, 1), Muscles);

        Assert.Equal(new MuscleWork(6, 1, LowerBodyCompound: true), work["Quads"]);
        // 48 + 6 (two sets over 4) + 12 (near failure) + 6 (lower-body compound) = 72, capped at 60.
        Assert.Equal(60, MuscleRecovery.Hours(work["Quads"]));
        Assert.Equal(Start.AddHours(60), MuscleRecovery.RestedAt(Sets(Squat, 6, 0), Muscles, RecoverySpeed.Normal)["Quads"]);
    }

    [Theory]
    [InlineData(RecoverySpeed.Faster, 0.75)]
    [InlineData(RecoverySpeed.Normal, 1)]
    [InlineData(RecoverySpeed.Slower, 1.25)]
    public void Recovery_speed_shifts_every_window_by_a_quarter(RecoverySpeed speed, double factor)
    {
        MuscleWork[] cases = [new(2, 3, false), new(4, 2, false), new(6, 1, true), new(10, 0, false), new(2, 4, true)];
        foreach (var work in cases)
            Assert.Equal(MuscleRecovery.Hours(work) * factor, MuscleRecovery.Hours(work, speed), 6);

        Assert.Equal(27, MuscleRecovery.Hours(new MuscleWork(2, 3, false), RecoverySpeed.Faster));
        Assert.Equal(45, MuscleRecovery.Hours(new MuscleWork(6, 1, true), RecoverySpeed.Faster));
    }

    [Fact]
    public void A_helper_muscle_counts_half_of_each_set()
    {
        var work = MuscleRecovery.SessionWork(Sets(Bench, 4, 2), Muscles);

        Assert.Equal(4, work["Chest"].FractionalSets);
        Assert.Equal(2, work["Triceps"].FractionalSets);
        Assert.Equal(2, work["Front delts"].FractionalSets);
        // Two fractional sets but RIR 2: not light, so the base 48 h.
        Assert.Equal(48, MuscleRecovery.Hours(work["Triceps"]));
    }

    [Theory]
    [InlineData(3, 3, 36)]   // light
    [InlineData(4, 3, 48)]   // more than light, not many
    [InlineData(3, 2, 48)]   // few sets, but not easy
    [InlineData(6, 2, 54)]   // two sets over 4
    [InlineData(8, 2, 60)]   // many sets: +12
    [InlineData(12, 2, 60)]  // volume adds at most 12
    [InlineData(3, 1, 60)]   // near failure: +12
    public void Hours_follow_sets_and_reps_in_reserve(double sets, int rir, double hours) =>
        Assert.Equal(hours, MuscleRecovery.Hours(new MuscleWork(sets, rir, false)));

    [Fact]
    public void Only_a_lower_body_compound_adds_six_hours()
    {
        Assert.True(MuscleRecovery.IsLowerBodyCompound(Muscles[Squat]));
        Assert.False(MuscleRecovery.IsLowerBodyCompound(Muscles[LegExtension]));
        Assert.False(MuscleRecovery.IsLowerBodyCompound(Muscles[Bench]));
        Assert.False(MuscleRecovery.IsLowerBodyCompound([new("Calves", true), new("Hamstrings")]));
        Assert.Equal(54, MuscleRecovery.Hours(MuscleRecovery.SessionWork(Sets(Squat, 4, 2), Muscles)["Quads"]));
        Assert.Equal(48, MuscleRecovery.Hours(MuscleRecovery.SessionWork(Sets(LegExtension, 4, 2), Muscles)["Quads"]));
    }

    [Fact]
    public void Warm_ups_and_cardio_dont_count_failure_sets_are_rir_0_and_missing_rir_is_a_normal_set()
    {
        TrainingSetData[] sets =
        [
            Set(Curl, 5, marker: SetMarker.WarmUp), Set(Curl, 5, marker: SetMarker.WarmUp),
            Set(Curl, null), Set(Curl, 3, marker: SetMarker.Failure),
            Set(Curl, null) with { Type = ExerciseType.Cardio },
        ];

        Assert.Equal(new MuscleWork(2, 0, false), MuscleRecovery.SessionWork(sets, Muscles)["Biceps"]);
        Assert.Equal(new MuscleWork(1, 2, false), MuscleRecovery.SessionWork([Set(Curl, null)], Muscles)["Biceps"]);
    }

    [Fact]
    public void Each_session_counts_on_its_own_and_the_latest_rested_time_wins()
    {
        Guid monday = Guid.NewGuid(), tuesday = Guid.NewGuid();
        var sets = Sets(Squat, 8, 0, monday, Start).Concat(Sets(LegExtension, 2, 3, tuesday, Start.AddHours(20)));

        var rested = MuscleRecovery.RestedAt(sets, Muscles, RecoverySpeed.Normal);

        Assert.Equal(Start.AddHours(60), rested["Quads"]);          // Monday's 60 h outlasts Tuesday's 20 + 36
        Assert.Equal(Start.AddHours(60), rested["Legs"]);
        Assert.False(rested.ContainsKey("Hamstrings"));
    }

    [Fact]
    public void An_area_trained_in_general_tires_every_muscle_in_it()
    {
        var press = Guid.NewGuid();
        var rested = MuscleRecovery.RestedAt(Sets(press, 2, 3), new Dictionary<Guid, IReadOnlyList<TargetMuscleData>> { [press] = [new("Shoulders", true)] }, RecoverySpeed.Normal);

        Assert.Equal(Start.AddHours(36), rested["Side delts"]);
        Assert.Equal(Start.AddHours(36), rested["Shoulders"]);
    }
}
