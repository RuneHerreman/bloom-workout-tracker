using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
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
public class ActivityInbox(ActivityWorkoutMapper mapper, WorkoutRouteSync routes, InboxTracks tracks)
{
    /// <summary>A workout logged by hand is stamped when it was logged, often after the session: look this far around it.</summary>
    public static readonly TimeSpan BeforeStart = TimeSpan.FromHours(2);
    public static readonly TimeSpan AfterEnd = TimeSpan.FromHours(3);

    /// <summary>Slack for clocks that differ a little between a watch and a phone.</summary>
    public static readonly TimeSpan ClockSlack = TimeSpan.FromMinutes(10);

    /// <summary>
    /// Workouts the person logged around the time of this activity: candidates for "that's the one I logged". A workout
    /// whose real start and end are known (a recording or a GPS track) only counts when it actually overlaps; a run
    /// that ended before this ride started is not the same session.
    /// </summary>
    public static async Task<IReadOnlyList<LoggedWorkoutBrief>> Overlapping(IUnitOfWork uow, InboxActivity activity, CancellationToken ct)
    {
        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var around = await repo.LoggedBetween(activity.UserId, WorkoutKinds.All, activity.StartedAt - BeforeStart, activity.EndedAt + AfterEnd, ct);
        if (around.Count == 0) return around;
        var workouts = await repo.ByIds(activity.UserId, [.. around.Select(b => EntityId.New<LoggedWorkoutId>(b.Id))], ct);
        var spans = workouts.ToDictionary(w => w.Id.Value, w => w.KnownTimeSpan());
        return [.. around.Where(b => Overlaps(activity, spans.GetValueOrDefault(b.Id)))];
    }

    /// <summary>Whether it ran during this time, give or take <see cref="ClockSlack"/>. Unknown times could be anything around it.</summary>
    public static bool Overlaps(InboxActivity activity, (DateTime Start, DateTime End)? span) =>
        Overlaps(activity.StartedAt, activity.EndedAt, span);

    public static bool Overlaps(DateTime start, DateTime end, (DateTime Start, DateTime End)? span) =>
        span is not { } s || (s.Start < end + ClockSlack && start < s.End + ClockSlack);

    /// <summary>Logs the activity as this kind of log, with its route, and marks it accepted. Callers save with <c>IUnitOfWork.Do</c>.</summary>
    public async Task<Guid> Accept(IUnitOfWork uow, InboxActivity item, WorkoutKind kind, CancellationToken ct)
    {
        if (item.Status != InboxStatus.Pending) throw new InboxActivityConflictException("This activity was already decided.");

        // Null: the source isn't answering. The workout is logged without its route, and AttachInboxTracks brings that later.
        var track = await tracks.Fetch(uow, item, ct);
        var input = await mapper.Map(item.Source, InboxTracks.ToActivity(item), track ?? [], ct)
            ?? throw new InboxActivityConflictException($"Bloom has no exercise for '{item.Exercise}', so this can't be logged.");

        List<LoggedExercise> exercises;
        try { exercises = [.. input.Exercises.Select(e => e.ToLoggedExercise())]; }
        catch (ArgumentException ex) { throw new InboxActivityConflictException(ex.Message); }

        var log = LoggedWorkout.Create(item.UserId, input.Name, exercises, input.Note, input.LoggedAt, input.ExternalId, kind: kind);
        log.AttachActivity(Recording(item, track));
        await uow.Repo<ILoggedWorkoutRepository>().Save(log);
        await routes.Sync(uow, log, ct);

        item.Accept(log.Id.Value);
        if (track is not null) item.SettleTrack();
        await uow.Repo<IInboxActivityRepository>().Save(item);
        return log.Id.Value;
    }

    /// <summary>What the device recorded, to keep on the workout it becomes or is merged into.</summary>
    public static WorkoutActivity Recording(InboxActivity item, IReadOnlyList<ActivityTrackPoint>? track = null) =>
        RecordedTrack.Recording(item.Source, item.ActivityId, item.StartedAt, item.ElapsedSeconds, item.AvgHeartRate, item.Kcal, track);

    public static async Task<InboxActivity> Find(IUnitOfWork uow, UserId userId, Guid id, CancellationToken ct) =>
        await uow.Repo<IInboxActivityRepository>().ByIdFor(userId, new InboxActivityId(id), ct)
        ?? throw new InboxActivityNotFoundException("That activity is not in your inbox.");
}
