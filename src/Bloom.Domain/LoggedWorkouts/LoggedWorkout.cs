using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts.DomainEvents;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.LoggedWorkouts;

public readonly record struct LoggedWorkoutId(Guid Value) : IEntityId;

public class LoggedWorkout : AggregateRoot<LoggedWorkoutId>
{
    private readonly List<LoggedExercise> _loggedExercises = new();

    public UserId UserId { get; private set; }
    public DateTime LoggedAt { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string? Note { get; private set; }
    /// <summary>How hard the whole session felt (Foster CR-10). Null = not rated; never 0 by default.</summary>
    public SessionRpe? SessionRpe { get; private set; }
    /// <summary>When the session started and finished, in UTC: both or neither. Null = not recorded, so its length is estimated.</summary>
    public DateTime? StartedAt { get; private set; }
    public DateTime? EndedAt { get; private set; }
    public static readonly TimeSpan MinSessionLength = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan MaxSessionLength = TimeSpan.FromHours(4);
    public IReadOnlyList<LoggedExercise> LoggedExercises => _loggedExercises.AsReadOnly();
    /// <summary>The device recording that goes with this workout (its time and heart rate); null when there is none.</summary>
    public WorkoutActivity? Activity { get; private set; }

    private LoggedWorkout() { }

    private LoggedWorkout(
        LoggedWorkoutId id,
        UserId userId,
        string name,
        string? note,
        DateTime loggedAt,
        List<LoggedExercise> loggedExercises) : base(id)
    {
        UserId = userId;
        Name = name;
        Note = note;
        LoggedAt = loggedAt;
        _loggedExercises = loggedExercises;
    }

    public string? ExternalId { get; private set; }

    /// <summary>
    /// Id the client made up when it first sent this workout (offline outbox). A retried create with the same
    /// id (per user) is the same workout, never a second one. Null for workouts logged online or imported.
    /// </summary>
    public Guid? ClientId { get; private set; }

    /// <summary>The template it was started from, so a program knows its workout was done (#156); the template may be gone.</summary>
    public Guid? TemplateId { get; private set; }

    /// <summary>A workout, or everyday activity that never counts as one (#392).</summary>
    public WorkoutKind Kind { get; private set; } = WorkoutKind.Workout;

    public static LoggedWorkout Create(
        UserId userId,
        string name,
        List<LoggedExercise> loggedExercises,
        string? note = null,
        DateTime? loggedAt = null,
        string? externalId = null,
        SessionRpe? sessionRpe = null,
        Guid? clientId = null,
        Guid? templateId = null,
        DateTime? startedAt = null,
        DateTime? endedAt = null,
        WorkoutKind kind = WorkoutKind.Workout)
    {
        var loggedWorkout = new LoggedWorkout(
            EntityId.New<LoggedWorkoutId>(),
            userId,
            name,
            note,
            loggedAt ?? DateTime.UtcNow,
            loggedExercises
        );
        loggedWorkout.ExternalId = externalId;
        loggedWorkout.ClientId = clientId;
        loggedWorkout.TemplateId = templateId;
        loggedWorkout.Kind = kind;
        loggedWorkout.SessionRpe = sessionRpe;
        loggedWorkout.TimeSession(startedAt, endedAt);

        loggedWorkout.ValidateState();
        loggedWorkout.RaiseDomainEvent(new WorkoutLogged(loggedWorkout.Id));

        return loggedWorkout;
    }

    /// <summary>
    /// The exercise's GPS track measured <paramref name="km"/>: its one cardio set takes that distance. Several cardio sets
    /// (intervals) share one track, so they are left alone. Returns whether anything changed.
    /// </summary>
    public bool TakeTrackDistance(int exerciseOrder, decimal km)
    {
        var exercise = _loggedExercises.FirstOrDefault(e => e.Order == exerciseOrder);
        var cardio = exercise?.CardioSets.ToList() ?? [];
        return cardio.Count == 1 && cardio[0].TakeTrackDistance(km);
    }

    public void Update(string name, string? note, DateTime loggedAt, List<LoggedExercise> loggedExercises, SessionRpe? sessionRpe = null,
        int? sessionMinutes = null)
    {
        MoveSession(loggedAt);
        // Null keeps what was recorded; a length of its own starts where the recorded one did, else when it was logged.
        if (sessionMinutes is { } minutes)
            TimeSession(StartedAt ?? loggedAt, (StartedAt ?? loggedAt).AddMinutes(Math.Clamp(minutes, 0, 24 * 60)));
        Name = name;
        SessionRpe = sessionRpe;
        Note = note;
        LoggedAt = loggedAt;
        _loggedExercises.Clear();
        _loggedExercises.AddRange(loggedExercises);
        // A set that is gone takes its confirmed peak with it.
        if (Activity is { PeakSeconds.Length: > 0 } a)
        {
            var sets = _loggedExercises.SelectMany(e => e.Sets.Select(s => (e.Order, s.Order))).ToHashSet();
            Activity = a.WithPeaks(a.Peaks.Where(p => sets.Contains((p.ExerciseOrder, p.SetOrder))));
        }

        ValidateState();
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
    }

    private LoggedExercise? LastExercise => _loggedExercises.MaxBy(e => e.Order);

    /// <summary>
    /// Where sets of <paramref name="exerciseId"/> logged now go, so they are built to follow on: onto the end of the last
    /// exercise when it is this one, else as a new exercise after everything (see <see cref="AddSets"/>).
    /// </summary>
    public (int ExerciseOrder, int FirstSetOrder) NextSlot(ExerciseId exerciseId) => LastExercise is { } last
        ? last.ExerciseId == exerciseId
            ? (last.Order, last.Sets.Count == 0 ? 0 : last.Sets.Max(s => s.Order) + 1)
            : (last.Order + 1, 0)
        : (0, 0);

    /// <summary>
    /// Adds sets after everything logged, in the order they were done: onto the last exercise when it is the same one,
    /// otherwise as a new exercise at the end (bench, squat, then bench again is three exercises). So the set logged
    /// last is always the last set of the last exercise, which is what <see cref="RemoveLastSet"/> takes off.
    /// <paramref name="added"/> must sit where <see cref="NextSlot"/> says.
    /// </summary>
    public void AddSets(LoggedExercise added)
    {
        var (order, firstSet) = NextSlot(added.ExerciseId);
        if (added.Order != order || added.Group is not null || added.Sets.Count == 0
            || added.Sets.Select(s => s.Order).Order().Where((o, i) => o != firstSet + i).Any())
            throw new InvalidOperationException("Added sets must follow on from the last ones logged.");

        var last = LastExercise;
        if (last is not null && last.ExerciseId == added.ExerciseId) last.AppendSets(added.Sets);
        else _loggedExercises.Add(added);

        ValidateState();
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
    }

    /// <summary>A workout keeps at least one set.</summary>
    public bool CanRemoveLastSet => _loggedExercises.Sum(e => e.Sets.Count) >= 2;

    /// <summary>
    /// Takes off the set that was logged last (the last of the last exercise); an exercise left without sets goes too.
    /// A workout with a single set can't lose it: delete the workout instead.
    /// </summary>
    public (ExerciseId ExerciseId, LoggedSet Set) RemoveLastSet()
    {
        var last = LastExercise;
        if (last is null || !CanRemoveLastSet)
            throw new InvalidOperationException("A workout keeps at least one set.");

        var set = last.RemoveLastSet();
        if (last.Sets.Count == 0) _loggedExercises.Remove(last);
        if (Activity is { PeakSeconds.Length: > 0 } a)
        {
            var sets = _loggedExercises.SelectMany(e => e.Sets.Select(s => (e.Order, s.Order))).ToHashSet();
            Activity = a.WithPeaks(a.Peaks.Where(p => sets.Contains((p.ExerciseOrder, p.SetOrder))));
        }

        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return (last.ExerciseId, set);
    }

    /// <summary>
    /// Changes what is written on the workout and when it was done; what is left out (null) stays. An empty note clears it.
    /// Returns whether anything changed.
    /// </summary>
    public bool Edit(string? name, string? note, DateTime? loggedAt)
    {
        var newName = string.IsNullOrWhiteSpace(name) ? Name : name.Trim();
        var newNote = note is null ? Note : string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        var newAt = loggedAt ?? LoggedAt;
        if (newName == Name && newNote == Note && newAt == LoggedAt) return false;

        MoveSession(newAt);
        Name = newName;
        Note = newNote;
        LoggedAt = newAt;
        ValidateState();
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
    }

    /// <summary>An implausible length (under 5 minutes, over 4 hours) is ignored: nothing is recorded.</summary>
    private void TimeSession(DateTime? start, DateTime? end)
    {
        var plausible = start is { } s && end is { } e && e - s >= MinSessionLength && e - s <= MaxSessionLength;
        StartedAt = plausible ? Utc(start!.Value) : null;
        EndedAt = plausible ? Utc(end!.Value) : null;
    }

    /// <summary>A workout moved to another date takes its recorded times along.</summary>
    private void MoveSession(DateTime loggedAt)
    {
        var shift = loggedAt - LoggedAt;
        StartedAt += shift;
        EndedAt += shift;
    }

    private static DateTime Utc(DateTime at) =>
        at.Kind == DateTimeKind.Local ? at.ToUniversalTime() : DateTime.SpecifyKind(at, DateTimeKind.Utc);

    /// <summary>Rates the whole session (null clears the rating). Returns whether anything changed.</summary>
    public bool RateSession(SessionRpe? sessionRpe)
    {
        if (SessionRpe == sessionRpe) return false;
        SessionRpe = sessionRpe;
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
    }

    /// <summary>Switches between a workout and everyday activity. Returns whether anything changed.</summary>
    public bool ChangeKind(WorkoutKind kind)
    {
        if (Kind == kind) return false;
        Kind = kind;
        ValidateState();
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
    }

    /// <summary>Adds to the note on a new line; what was there stays.</summary>
    public void AppendNote(string addition)
    {
        Asserts.EnsureNotEmpty(addition);
        Note = string.IsNullOrWhiteSpace(Note) ? addition.Trim() : $"{Note}\n{addition.Trim()}";
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
    }

    /// <summary>
    /// When the workout really started and ended, if that is known: from the device's recording, or from a GPS track
    /// (it starts at <see cref="LoggedAt"/> and lasts its cardio time). Null for a workout logged by hand, which is
    /// stamped when it was logged, often after the session.
    /// </summary>
    public (DateTime Start, DateTime End)? KnownTimeSpan()
    {
        if (Activity is { } a) return (a.StartedAtUtc, a.StartedAtUtc.AddSeconds(a.ElapsedSeconds));
        if (!_loggedExercises.Any(e => e.GpxData is not null)) return null;
        var length = _loggedExercises.SelectMany(e => e.CardioSets).Aggregate(TimeSpan.Zero, (t, set) => t + (set.Duration?.Value ?? TimeSpan.Zero));
        return length > TimeSpan.Zero ? (LoggedAt, LoggedAt + length) : null;
    }

    /// <summary>Links the device's recording of this workout (a merge from the inbox). Returns whether anything changed.</summary>
    public bool AttachActivity(WorkoutActivity activity)
    {
        if (Activity == activity) return false;
        Activity = activity;
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
    }

    /// <summary>One cardio exercise without a file: the only case where it's clear which exercise a recorded track belongs to.</summary>
    public bool CanTakeTrack => TrackExercise() is { GpxData: null };

    /// <summary>Puts a recorded track on the workout's one cardio exercise; never over a file that is there. Returns whether it did.</summary>
    public bool AttachTrack(string gpxData)
    {
        if (TrackExercise() is not { GpxData: null } exercise) return false;
        exercise.AttachTrack(gpxData);
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
    }

    /// <summary>Fills in the distance and time its one cardio exercise was logged without, when it is a single set; what is there stays.</summary>
    public void FillFromTrack(decimal km, TimeSpan time)
    {
        if (TrackExercise()?.CardioSets.ToList() is [var set]) set.FillFromTrack(km, time);
    }

    private LoggedExercise? TrackExercise()
    {
        var cardio = _loggedExercises.Where(e => e.CardioSets.Any()).Take(2).ToList();
        return cardio.Count == 1 ? cardio[0] : null;
    }

    /// <summary>Saves which moment of the recording each set peaked at; every set must exist. Returns whether anything changed.</summary>
    public bool ConfirmSetPeaks(IEnumerable<SetHeartRatePeak> peaks)
    {
        if (Activity is null) throw new InvalidOperationException("Only a workout with a recording has set peaks.");
        var list = peaks.ToList();
        var sets = _loggedExercises.SelectMany(e => e.Sets.Select(s => (e.Order, s.Order))).ToHashSet();
        if (list.Any(p => !sets.Contains((p.ExerciseOrder, p.SetOrder))))
            throw new ArgumentException("A peak belongs to a set of this workout.", nameof(peaks));
        return AttachActivity(Activity.WithPeaks(list));
    }

    /// <summary>Renames a gear item on every exercise that used it. Returns whether anything changed.</summary>
    public bool RenameGear(string from, string to)
    {
        var changed = false;
        foreach (var exercise in _loggedExercises)
            changed |= exercise.RenameGear(from, to);
        if (changed) RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return changed;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Name);
        if (!Enum.IsDefined(Kind)) throw new ArgumentException("Unknown kind of log.");
        ExerciseGroups.EnsureValid(_loggedExercises.Select(e => (e.Order, e.Group)));
    }
}
