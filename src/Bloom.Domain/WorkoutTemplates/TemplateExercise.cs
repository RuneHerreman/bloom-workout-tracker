using Bloom.Domain.Exercises;
using Bloom.Domain.Shared;
using Bloom.Domain.Shared.ValueObjects;

namespace Bloom.Domain.WorkoutTemplates;

public readonly record struct TemplateExerciseId(Guid Value) : IEntityId;

public class TemplateExercise : Entity<TemplateExerciseId>
{
    private readonly List<PlannedSet> _sets = [];

    public ExerciseId ExerciseId { get; private set; }
    public int Order { get; private set; }
    public string? Note { get; private set; }
    public List<string> Gear { get; private set; } = [];
    /// <summary>Superset/circuit membership (A1, A2...). Null = a normal exercise.</summary>
    public ExerciseGroup? Group { get; private set; }
    public IReadOnlyList<PlannedSet> Sets => _sets.AsReadOnly();

    private TemplateExercise() { }

    /// <summary>Renames a gear item planned for this exercise. Returns whether anything changed.</summary>
    internal bool RenameGear(string from, string to)
    {
        if (!Gear.Contains(from)) return false;
        Gear = Gear.Select(g => g == from ? to : g).Distinct().ToList();
        return true;
    }

    private TemplateExercise(
        TemplateExerciseId id,
        ExerciseId exerciseId,
        int order,
        string? note,
        List<string> gear,
        ExerciseGroup? group,
        List<PlannedSet> sets) : base(id)
    {
        ExerciseId = exerciseId;
        Order = order;
        Note = note;
        Gear = gear;
        Group = group;
        _sets = sets;
    }

    public static TemplateExercise Create(
        ExerciseId exerciseId,
        int order,
        List<PlannedSet> sets,
        TemplateExerciseId? id = null,
        string? note = null,
        List<string>? gear = null,
        ExerciseGroup? group = null)
    {
        var te = new TemplateExercise(id ?? EntityId.New<TemplateExerciseId>(), exerciseId, order, note, gear ?? [], group, sets);
        te.ValidateState();
        return te;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(ExerciseId);
        Asserts.EnsureNotNegative(Order);
        Asserts.EnsureNotEmpty(_sets);
    }
}
