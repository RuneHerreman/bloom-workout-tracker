using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public readonly record struct InboxActivityId(Guid Value) : IEntityId;

/// <summary>What happens to the activities a connected source reports.</summary>
public enum InboxMode
{
    /// <summary>They wait in the inbox until the person logs or dismisses them.</summary>
    Inbox,
    /// <summary>Those matching the person's rules become workouts at once; the rest wait in the inbox.</summary>
    Auto,
    /// <summary>Not fetched at all.</summary>
    Off,
}

public enum InboxStatus
{
    /// <summary>Waiting for the person to decide.</summary>
    Pending,
    /// <summary>Became a logged workout (by hand or by a rule).</summary>
    Accepted,
    /// <summary>Is the workout the person logged themselves; no second one was made.</summary>
    Merged,
    Dismissed,
}

/// <summary>
/// An activity a connected app reported that waits for a decision before it becomes a workout: accept it, say it is
/// a workout already logged, or dismiss it. One per (user, source, id at the source), so syncing again never brings it back.
/// </summary>
public class InboxActivity : AggregateRoot<InboxActivityId>
{
    public UserId UserId { get; private set; }
    /// <summary>Which app reported it ("google-health"); with <see cref="ActivityId"/> it is the import key.</summary>
    public string Source { get; private set; } = string.Empty;
    public string ActivityId { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    /// <summary>The catalog exercise it becomes ("Outdoor Run").</summary>
    public string Exercise { get; private set; } = string.Empty;
    /// <summary>A coarse kind ("running", "strength", ...) the person's rules can filter on.</summary>
    public string Category { get; private set; } = string.Empty;
    public DateTime StartedAt { get; private set; }
    public int ElapsedSeconds { get; private set; }
    public int MovingSeconds { get; private set; }
    public double DistanceMeters { get; private set; }
    public int? AvgHeartRate { get; private set; }
    public int? Kcal { get; private set; }
    /// <summary>The source has a GPS track for it, fetched when it is logged.</summary>
    public bool HasTrack { get; private set; }
    /// <summary>It was logged or linked, and its track still has to be fetched for the workout.</summary>
    public bool TrackPending { get; private set; }
    public InboxStatus Status { get; private set; }
    /// <summary>The workout it became or was merged into.</summary>
    public Guid? LoggedWorkoutId { get; private set; }
    public DateTime CreatedAt { get; private set; }

    private InboxActivity() { }

    private InboxActivity(InboxActivityId id, UserId userId, string source, string activityId) : base(id)
    {
        UserId = userId;
        Source = source;
        ActivityId = activityId;
        CreatedAt = DateTime.UtcNow;
    }

    public static InboxActivity Create(UserId userId, string source, string activityId, string name, string exercise, string category,
        DateTime startedAt, int elapsedSeconds, int movingSeconds, double distanceMeters, int? avgHeartRate, int? kcal, bool hasTrack = false)
    {
        var a = new InboxActivity(EntityId.New<InboxActivityId>(), userId, source, activityId)
        {
            Name = name.Trim(),
            Exercise = exercise.Trim(),
            Category = category.Trim(),
            StartedAt = startedAt,
            ElapsedSeconds = elapsedSeconds,
            MovingSeconds = movingSeconds,
            DistanceMeters = distanceMeters,
            AvgHeartRate = avgHeartRate,
            Kcal = kcal,
            HasTrack = hasTrack,
            Status = InboxStatus.Pending,
        };
        a.ValidateState();
        return a;
    }

    public DateTime EndedAt => StartedAt.AddSeconds(Math.Max(ElapsedSeconds, MovingSeconds));
    public int DurationMinutes => Math.Max(ElapsedSeconds, MovingSeconds) / 60;

    public void Accept(Guid loggedWorkoutId) => Decide(InboxStatus.Accepted, loggedWorkoutId);

    public void MergeInto(Guid loggedWorkoutId) => Decide(InboxStatus.Merged, loggedWorkoutId);

    public void Dismiss() => Decide(InboxStatus.Dismissed, null);

    /// <summary>Takes a dismissal back: the activity waits again. One that was logged stays logged (delete the workout instead).</summary>
    public void Reopen()
    {
        if (Status != InboxStatus.Dismissed) throw new InvalidOperationException("Only a dismissed activity can be brought back.");
        Status = InboxStatus.Pending;
    }

    /// <summary>The track is on the workout, or there is no place for it: don't ask the source again.</summary>
    public void SettleTrack() => TrackPending = false;

    private void Decide(InboxStatus status, Guid? workoutId)
    {
        if (Status != InboxStatus.Pending) throw new InvalidOperationException("This activity was already decided.");
        Status = status;
        LoggedWorkoutId = workoutId;
        TrackPending = HasTrack && workoutId is not null;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Source);
        Asserts.EnsureNotEmpty(ActivityId);
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureNotEmpty(Exercise);
    }
}
