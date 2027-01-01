using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>
/// Said by hand: the workout planned on <see cref="Date"/> was done by this logged one, or (null) by none of them. Without
/// a link the day finds its own, by template or by sport.
/// </summary>
public record ProgramLink : ValueObject
{
    public DateOnly Date { get; init; }
    public Guid? WorkoutId { get; init; }

    private ProgramLink() { }

    public static ProgramLink Create(DateOnly date, Guid? workoutId)
    {
        if (workoutId == Guid.Empty) throw new ArgumentException("Pick a workout.");
        return new ProgramLink { Date = date, WorkoutId = workoutId };
    }
}
