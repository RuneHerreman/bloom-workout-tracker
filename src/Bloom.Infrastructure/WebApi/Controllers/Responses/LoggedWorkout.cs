using Bloom.Application.Contracts;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Infrastructure.WebApi.Controllers.Responses;

public record LoggedWorkout(
    Guid Id,
    Guid UserId,
    DateTime LoggedAt,
    string Name,
    string? Note,
    int? SessionRpe,
    IReadOnlyList<LoggedExercise> Exercises,
    /// <summary>The activity source that brought it in ("google-health", "strava"); null when it was logged in Bloom.</summary>
    string? Source = null,
    /// <summary>The device recording linked to it (merged from the inbox); null when there is none.</summary>
    WorkoutRecording? Recording = null,
    /// <summary>When the session started and finished; both null when its length wasn't recorded.</summary>
    DateTime? StartedAt = null,
    DateTime? EndedAt = null,
    /// <summary>A workout, or everyday activity that never counts as one.</summary>
    WorkoutKind Kind = WorkoutKind.Workout
);

/// <summary>When a device recorded the workout and what it measured; the trace comes from <c>/logs/{id}/heart-rate</c>.</summary>
public record WorkoutRecording(string Source, DateTime StartedAt, int ElapsedSeconds, int? AvgHeartRate, int? Kcal, IReadOnlyList<SetPeak> Peaks);

/// <summary>A set's confirmed heart-rate peak: seconds after the recording started.</summary>
public record SetPeak(int ExerciseOrder, int SetOrder, int Second);

public record LoggedExercise(
    Guid ExerciseId,
    int Order,
    string? GpxData,
    string? Note,
    IReadOnlyList<string> Gear,
    ExerciseGroup? Group,
    IReadOnlyList<LoggedSet> Sets,
    /// <summary>It has a GPS track, also when <see cref="GpxData"/> was left out of a list (<c>?tracks=false</c>).</summary>
    bool HasRoute = false
);

public record LoggedSet(
    string Type,
    int Order,
    TimeSpan? Duration,
    decimal? Distance,
    string? DistanceUnit,
    int? Reps,
    decimal? Weight,
    string? WeightUnit,
    int? Rir,
    string? Marker,
    decimal? LoadKg
);

public static class LoggedWorkoutExtensions
{
    public static LoggedWorkout ToResponse(this LoggedWorkoutData data, bool tracks = true) =>
        new(
            data.Id,
            data.UserId,
            data.LoggedAt,
            data.Name,
            data.Note,
            data.SessionRpe,
            data.LoggedExercises.Select(e => e.ToResponse(tracks)).ToList(),
            data.ExternalId is { } ext && ext.IndexOf(':') is > 0 and var colon ? ext[..colon] : null,
            data.Activity is { } a ? new WorkoutRecording(a.Source, DateTime.SpecifyKind(a.StartedAtUtc, DateTimeKind.Utc), a.ElapsedSeconds, a.AvgHeartRate, a.Kcal,
                // A recording saved before peaks existed reads its lists back as null.
                (a.PeakSeconds ?? []).Select((s, i) => new SetPeak(a.PeakExerciseOrders[i], a.PeakSetOrders[i], s)).ToList()) : null,
            data.StartedAt,
            data.EndedAt,
            data.Kind
        );

    public static LoggedExercise ToResponse(this LoggedExerciseData data, bool tracks = true) =>
        new(
            data.ExerciseId,
            data.Order,
            tracks ? data.GpxData : null,
            data.Note,
            data.Gear,
            data.Group?.ToResponse(),
            data.Sets.Select(s => s.ToResponse()).ToList(),
            data.HasTrack ?? !string.IsNullOrEmpty(data.GpxData)
        );

    public static LoggedSet ToResponse(this LoggedSetData data) =>
        new(
            data.Type.ToString(),
            data.Order,
            data.Duration,
            data.Distance?.Value,
            data.Distance?.Unit.ToString(),
            data.Reps,
            data.Weight?.Value,
            data.Weight?.Unit.ToString(),
            data.Rir,
            data.Marker?.ToString(),
            data.LoadKg
        );
}
