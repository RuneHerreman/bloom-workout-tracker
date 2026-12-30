using Bloom.Domain.Shared;

namespace Bloom.Domain.Injuries.ValueObjects;

/// <summary>What the user decided about an exercise for one injury (#396). Their choice always wins over Bloom's guess.</summary>
public record InjuryExercise : ValueObject
{
    public Guid ExerciseId { get; init; }
    /// <summary>True to avoid it; false when it's fine, although the area suggests otherwise.</summary>
    public bool Avoid { get; init; }

    private InjuryExercise() { }

    public static InjuryExercise Create(Guid exerciseId, bool avoid)
    {
        if (exerciseId == Guid.Empty) throw new ArgumentException("An exercise is missing its id.");
        return new InjuryExercise { ExerciseId = exerciseId, Avoid = avoid };
    }
}
