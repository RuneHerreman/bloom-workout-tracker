using Bloom.Domain.LoggedWorkouts.DomainEvents;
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
    public IReadOnlyList<LoggedExercise> LoggedExercises => _loggedExercises.AsReadOnly();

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

    public static LoggedWorkout Create(
        UserId userId,
        string name,
        List<LoggedExercise> loggedExercises,
        string? note = null,
        DateTime? loggedAt = null,
        string? externalId = null,
        SessionRpe? sessionRpe = null,
        Guid? clientId = null,
        Guid? templateId = null)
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
        loggedWorkout.SessionRpe = sessionRpe;

        loggedWorkout.ValidateState();
        loggedWorkout.RaiseDomainEvent(new WorkoutLogged(loggedWorkout.Id));

        return loggedWorkout;
    }

    public void Update(string name, string? note, DateTime loggedAt, List<LoggedExercise> loggedExercises, SessionRpe? sessionRpe = null)
    {
        Name = name;
        SessionRpe = sessionRpe;
        Note = note;
        LoggedAt = loggedAt;
        _loggedExercises.Clear();
        _loggedExercises.AddRange(loggedExercises);

        ValidateState();
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
    }

    /// <summary>Rates the whole session (null clears the rating). Returns whether anything changed.</summary>
    public bool RateSession(SessionRpe? sessionRpe)
    {
        if (SessionRpe == sessionRpe) return false;
        SessionRpe = sessionRpe;
        RaiseDomainEvent(new LoggedWorkoutUpdated(Id));
        return true;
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
        ExerciseGroups.EnsureValid(_loggedExercises.Select(e => (e.Order, e.Group)));
    }
}
