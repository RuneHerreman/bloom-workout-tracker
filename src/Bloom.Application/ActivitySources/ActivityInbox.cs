using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// The inbox of activities that wait for a decision before they become workouts. It is source-agnostic: whatever
/// connector puts an activity here, accepting turns it into a workout the same way (<see cref="ActivityWorkoutMapper"/>),
/// with the external id <c>&lt;source&gt;:&lt;id&gt;</c> so it is never imported twice.
/// </summary>
public class ActivityInbox(ActivityWorkoutMapper mapper, WorkoutRouteSync routes)
{
    /// <summary>A workout logged by hand is stamped when it was logged, often after the session: look this far around it.</summary>
    public static readonly TimeSpan BeforeStart = TimeSpan.FromHours(2);
    public static readonly TimeSpan AfterEnd = TimeSpan.FromHours(3);

    /// <summary>Workouts the person logged around the time of this activity: candidates for "that's the one I logged".</summary>
    public static async Task<IReadOnlyList<LoggedWorkoutBrief>> Overlapping(IUnitOfWork uow, InboxActivity activity, CancellationToken ct) =>
        await uow.Repo<ILoggedWorkoutRepository>().LoggedBetween(activity.UserId, activity.StartedAt - BeforeStart, activity.EndedAt + AfterEnd, ct);

    public static SourceActivity ToSource(InboxActivity item) =>
        new(item.ActivityId, item.Name, item.Exercise, item.StartedAt, item.ElapsedSeconds, item.MovingSeconds, item.DistanceMeters, HasTrack: item.HasTrack);

    /// <summary>Logs the activity as a workout and marks it accepted. Callers save with <c>IUnitOfWork.Do</c>.</summary>
    /// <param name="track">The activity's track, when the source has one and it could be fetched.</param>
    public async Task<Guid> Accept(IUnitOfWork uow, InboxActivity item, CancellationToken ct, IReadOnlyList<ActivityTrackPoint>? track = null)
    {
        if (item.Status != InboxStatus.Pending) throw new InboxActivityConflictException("This activity was already decided.");

        var input = await mapper.Map(item.Source, ToSource(item), track ?? [], ct)
            ?? throw new InboxActivityConflictException($"Bloom has no exercise for '{item.Exercise}', so this can't be logged.");

        List<LoggedExercise> exercises;
        try { exercises = [.. input.Exercises.Select(e => e.ToLoggedExercise())]; }
        catch (ArgumentException ex) { throw new InboxActivityConflictException(ex.Message); }

        var log = LoggedWorkout.Create(item.UserId, input.Name, exercises, input.Note, input.LoggedAt, input.ExternalId, null);
        log.AttachActivity(Recording(item, track));
        await uow.Repo<ILoggedWorkoutRepository>().Save(log);
        await routes.Sync(uow, log, ct);

        item.Accept(log.Id.Value);
        await uow.Repo<IInboxActivityRepository>().Save(item);
        return log.Id.Value;
    }

    /// <summary>Gives a workout the person logged this activity's recording, and its file if the workout has none.
    /// Callers save with <c>IUnitOfWork.Do</c>.</summary>
    public async Task Merge(IUnitOfWork uow, InboxActivity item, LoggedWorkout workout, IReadOnlyList<ActivityTrackPoint>? track, CancellationToken ct)
    {
        var hasFile = workout.LoggedExercises.Any(e => !string.IsNullOrEmpty(e.GpxData));
        // A recording that brought the workout its file stays: one without a track doesn't take its place.
        if (!item.HasTrack && hasFile && workout.Activity?.TrackChecked == true) return;

        var input = track is { Count: > 0 } ? await mapper.Map(item.Source, ToSource(item), track, ct) : null;
        if (input is not null)
            RecordedTrack.Attach(workout, new ExerciseId(input.Exercises[0].ExerciseId), input.Exercises[0].GpxData, Recording(item, track));
        else
            workout.AttachActivity(Recording(item, track));
        await uow.Repo<ILoggedWorkoutRepository>().Save(workout);
        if (input is not null) await routes.Sync(uow, workout, ct);
    }

    /// <summary>What the device measured goes in the workout's note, since a workout has no heart-rate field of its own.</summary>
    public static string? Measured(int? avgHeartRate, int? kcal)
    {
        var measured = new List<string>();
        if (avgHeartRate is { } hr) measured.Add($"avg {hr} bpm");
        if (kcal is { } k) measured.Add($"{k} kcal");
        return measured.Count == 0 ? null : $"Measured: {string.Join(", ", measured)}";
    }

    /// <summary>What the device recorded, to keep on the workout it becomes or is merged into.</summary>
    public static WorkoutActivity Recording(InboxActivity item, IReadOnlyList<ActivityTrackPoint>? track = null) =>
        RecordedTrack.Recording(item.Source, item.ActivityId, item.StartedAt, item.ElapsedSeconds, item.AvgHeartRate, item.Kcal, track);

    public static async Task<InboxActivity> Find(IUnitOfWork uow, UserId userId, Guid id, CancellationToken ct) =>
        await uow.Repo<IInboxActivityRepository>().ByIdFor(userId, new InboxActivityId(id), ct)
        ?? throw new InboxActivityNotFoundException("That activity is not in your inbox.");
}
