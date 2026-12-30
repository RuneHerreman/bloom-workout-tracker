using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Injuries.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Injuries;

public readonly record struct InjuryId(Guid Value) : IEntityId;

/// <summary>
/// The days a body area was injured and the exercises to stay away from meanwhile (#396). Several can run at the same time;
/// everything else about training goes on.
/// </summary>
public class Injury : AggregateRoot<InjuryId>
{
    public const int MaxExercises = 1000;

    private readonly List<InjuryExercise> _exercises = [];

    public UserId UserId { get; private set; }
    public InjuryArea Area { get; private set; }
    /// <summary>Null for both, or for an area without sides.</summary>
    public InjurySide? Side { get; private set; }
    /// <summary>The first day with it.</summary>
    public DateOnly StartDate { get; private set; }
    /// <summary>The last day with it; null = still there.</summary>
    public DateOnly? EndDate { get; private set; }
    /// <summary>What the user decided about each exercise; one that isn't here was never asked about.</summary>
    public IReadOnlyList<InjuryExercise> Exercises => _exercises.AsReadOnly();

    public bool IsActive => EndDate is null;

    private Injury() { }

    private Injury(InjuryId id, UserId userId) : base(id) => UserId = userId;

    public static Injury Create(UserId userId, InjuryArea area, InjurySide? side, DateOnly start, DateOnly? end, IEnumerable<InjuryExercise> exercises)
    {
        var injury = new Injury(EntityId.New<InjuryId>(), userId);
        injury.Change(area, side, start, end, exercises);
        return injury;
    }

    public void Change(InjuryArea area, InjurySide? side, DateOnly start, DateOnly? end, IEnumerable<InjuryExercise> exercises)
    {
        Area = area;
        Side = side;
        StartDate = start;
        EndDate = end;
        var chosen = exercises.ToList();
        _exercises.Clear();
        _exercises.AddRange(chosen);
        ValidateState();
    }

    /// <summary>Whether the exercise was to be avoided on that day.</summary>
    public bool Affects(Guid exerciseId, DateOnly day) =>
        StartDate <= day && !(EndDate < day) && _exercises.Any(e => e.Avoid && e.ExerciseId == exerciseId);

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (!Enum.IsDefined(Area)) throw new ArgumentException("Unknown body area.");
        if (Side is { } side && (!Enum.IsDefined(side) || !InjuryAreas.HasSides(Area))) throw new ArgumentException("This body area has no left or right.");
        if (EndDate < StartDate) throw new ArgumentException("The last day can't be before the first.");
        if (_exercises.Count > MaxExercises) throw new ArgumentException($"An injury lists at most {MaxExercises} exercises.");
        if (_exercises.DistinctBy(e => e.ExerciseId).Count() != _exercises.Count) throw new ArgumentException("An exercise is either avoided or fine, once.");
    }
}
