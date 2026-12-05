using Bloom.Domain.Shared.ValueObjects;

namespace Bloom.Application.Contracts;

/// <summary>Superset/circuit membership as it arrives from a client: group letter and 1-based position (A1, A2...).</summary>
public sealed record ExerciseGroupInput(string Letter, int Position)
{
    public ExerciseGroup ToDomain() => ExerciseGroup.Create(Letter, Position);
}
