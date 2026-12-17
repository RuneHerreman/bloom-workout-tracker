using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.LoggedWorkouts;

/// <summary>When a workout really happened: what the inbox uses to decide "that's the one I logged".</summary>
public sealed class LoggedWorkoutTimeSpanTests
{
    private static readonly DateTime At = new(2026, 12, 12, 7, 0, 0, DateTimeKind.Utc);

    private static LoggedWorkout Workout(string? gpx, params LoggedSet[] sets) =>
        LoggedWorkout.Create(EntityId.New<UserId>(), "Morning run",
            [LoggedExercise.Create(EntityId.New<ExerciseId>(), 0, [.. sets], gpxData: gpx)], loggedAt: At);

    [Fact]
    public void KnownTimeSpan_WithAGpsTrack_LastsItsCardioTime()
    {
        var run = Workout("<gpx/>", LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(42), 8.2m, DistanceUnit.Km));

        Assert.Equal((At, At.AddMinutes(42)), run.KnownTimeSpan());
    }

    [Fact]
    public void KnownTimeSpan_LoggedByHand_IsUnknown()
    {
        var lift = Workout(null, LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2));

        Assert.Null(lift.KnownTimeSpan());
    }

    [Fact]
    public void KnownTimeSpan_WithARecording_IsTheRecording()
    {
        var lift = Workout(null, LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2));
        var start = At.AddMinutes(-50);
        lift.AttachActivity(WorkoutActivity.Create("google-health", "1", start, 3000, null, null));

        Assert.Equal((start, start.AddSeconds(3000)), lift.KnownTimeSpan());
    }
}
