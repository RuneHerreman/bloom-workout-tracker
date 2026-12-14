using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;

namespace Bloom.Application.ActivitySources;

/// <summary>Whether a workout the person logged is clearly the one an app recorded.</summary>
public enum LoggedMatch
{
    None,
    /// <summary>One workout of the same exercise around that time, still without a file.</summary>
    Clear,
    /// <summary>There are candidates, but which one (if any) is the person's call.</summary>
    Unclear,
}

/// <summary>What an app that records tracks (Strava) knows about a workout: its file, and in it the heart rate.</summary>
public static class RecordedTrack
{
    // shortcut: the one connector that delivers tracks; make it a list when a second one does.
    private const string RecordingApp = "strava";

    /// <summary>Its heart rate counts before the watch's, however little of it there is.</summary>
    public static bool IsFromRecordingApp(LoggedWorkout workout) =>
        workout.ExternalId?.StartsWith(ActivityWorkoutMapper.ExternalId(RecordingApp, string.Empty), StringComparison.Ordinal) == true
        || workout.Activity?.Source == RecordingApp;

    public static async Task<bool> IsFromRecordingApp(IUnitOfWork uow, LoggedWorkoutId id)
    {
        var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(id);
        return workout.HasValue && IsFromRecordingApp(workout.Value);
    }

    /// <param name="track">What was fetched; null when the fetch still has to succeed.</param>
    public static WorkoutActivity Recording(string source, string activityId, DateTime startedAt, int elapsedSeconds, int? avgHeartRate, int? kcal,
        IReadOnlyList<ActivityTrackPoint>? track)
    {
        var own = track?.Where(p => HeartRateQuality.IsReading(p.HeartRate)).Select(p => p.HeartRate!.Value).ToList();
        var recording = WorkoutActivity.Create(source, activityId, startedAt, elapsedSeconds,
            own is { Count: > 0 } ? (int)Math.Round(own.Average()) : avgHeartRate, kcal);
        return track is null ? recording : recording.WithTrackChecked();
    }

    /// <summary>Puts an app's recording on a workout, and its file on the exercise when the workout has none yet.</summary>
    public static void Attach(LoggedWorkout workout, ExerciseId exercise, string? gpxData, WorkoutActivity recording)
    {
        if (gpxData is not null) workout.AttachTrack(exercise, gpxData);
        workout.AttachActivity(workout.Activity is { } before ? recording.TakingOver(before) : recording);
    }

    /// <summary>The workout the person logged that this activity most likely is (see <see cref="LoggedMatch"/>).</summary>
    public static async Task<(LoggedMatch Match, LoggedWorkout? Workout)> FindLogged(
        IUnitOfWork uow, UserId userId, DateTime start, DateTime end, ExerciseId exercise, CancellationToken ct)
    {
        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var near = await repo.LoggedBetween(userId, start - ActivityInbox.BeforeStart, end + ActivityInbox.AfterEnd, ct);
        if (near.Count == 0) return (LoggedMatch.None, null);

        var same = (await repo.ByIds(userId, [.. near.Select(w => new LoggedWorkoutId(w.Id))], ct))
            .Where(w => !IsFromRecordingApp(w) && w.LoggedExercises.Any(e => e.ExerciseId == exercise))
            .ToList();
        return same switch
        {
            [] => (LoggedMatch.None, null),
            [var one] when one.LoggedExercises.All(e => string.IsNullOrEmpty(e.GpxData)) => (LoggedMatch.Clear, one),
            _ => (LoggedMatch.Unclear, null),
        };
    }
}
