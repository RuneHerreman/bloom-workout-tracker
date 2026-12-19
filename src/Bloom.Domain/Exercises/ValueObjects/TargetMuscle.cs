using Bloom.Domain.Shared;

namespace Bloom.Domain.Exercises.ValueObjects;

/// <summary>A muscle an exercise works: main (what it's mainly for) or a helper.</summary>
public record TargetMuscle : ValueObject
{
    public string Value { get; } = string.Empty;

    /// <summary>True for the one or two muscles the exercise mainly works; the others help.</summary>
    public bool IsMain { get; }

    private TargetMuscle() { }

    private TargetMuscle(string value, bool isMain)
    {
        Value = value;
        IsMain = isMain;
    }

    public static TargetMuscle Create(string muscleGroup, bool isMain = false)
    {
        var muscle = new TargetMuscle(muscleGroup, isMain);
        muscle.Validate();
        return muscle;
    }

    private void Validate()
    {
        Asserts.EnsureNotEmpty(Value);
    }
}
