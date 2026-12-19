using System.ComponentModel.DataAnnotations.Schema;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Shared.ValueObjects;

namespace Bloom.Domain.LoggedWorkouts;

public readonly record struct LoggedExerciseId(Guid Value) : IEntityId;

public class LoggedExercise : Entity<LoggedExerciseId>
{
    private readonly List<LoggedSet> _sets = [];

    public ExerciseId ExerciseId { get; private set; }
    public int Order { get; private set; }
    public string? GpxData { get; private set; }
    public string? Note { get; private set; }
    public List<string> Gear { get; private set; } = [];
    /// <summary>Superset/circuit membership (A1, A2...). Null = a normal exercise.</summary>
    public ExerciseGroup? Group { get; private set; }

    public IReadOnlyList<LoggedSet> Sets => _sets.AsReadOnly();

    [NotMapped]
    public IEnumerable<LoggedSet> CardioSets => _sets.Where(s => s.Type == ExerciseType.Cardio);
    [NotMapped]
    public IEnumerable<LoggedSet> StrengthSets => _sets.Where(s => s.Type == ExerciseType.Strength);
    [NotMapped]
    public IEnumerable<LoggedSet> PlyometricSets => _sets.Where(s => s.Type == ExerciseType.Plyometric);

    private LoggedExercise() { }

    internal void AttachTrack(string gpxData) => GpxData = gpxData;

    /// <summary>Adds sets after the ones that are there; their order must follow on.</summary>
    internal void AppendSets(IEnumerable<LoggedSet> sets) => _sets.AddRange(sets);

    /// <summary>Takes the last set off. Only called while another is left.</summary>
    internal LoggedSet RemoveLastSet()
    {
        var last = _sets.MaxBy(s => s.Order)!;
        _sets.Remove(last);
        return last;
    }

    /// <summary>Renames a gear item used on this exercise. Returns whether anything changed.</summary>
    internal bool RenameGear(string from, string to)
    {
        if (!Gear.Contains(from)) return false;
        Gear = Gear.Select(g => g == from ? to : g).Distinct().ToList();
        return true;
    }

    private LoggedExercise(
        LoggedExerciseId id,
        ExerciseId exerciseId,
        int order,
        string? gpxData,
        string? note,
        List<string> gear,
        ExerciseGroup? group,
        List<LoggedSet> sets) : base(id)
    {
        ExerciseId = exerciseId;
        Order = order;
        GpxData = gpxData;
        Note = note;
        Gear = gear;
        Group = group;
        _sets = sets;
    }

    public static LoggedExercise Create(
        ExerciseId exerciseId,
        int order,
        List<LoggedSet> sets,
        string? gpxData = null,
        string? note = null,
        List<string>? gear = null,
        ExerciseGroup? group = null)
    {
        var loggedExercise = new LoggedExercise(
            EntityId.New<LoggedExerciseId>(),
            exerciseId,
            order,
            gpxData,
            note,
            gear ?? [],
            group,
            sets);

        loggedExercise.ValidateState();
        return loggedExercise;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(ExerciseId);
        Asserts.EnsureNotNegative(Order);
        Asserts.EnsureNotEmpty(_sets);
    }
}
