using Bloom.Domain.Exercises.ValueObjects;

namespace Bloom.Application.Contracts;

public sealed record ExerciseData
{
    public Guid Id { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public string Type { get; init; } = string.Empty;
    /// <summary>The share of body weight the exercise moves; null when it isn't a bodyweight exercise.</summary>
    public decimal? BodyweightShare { get; init; }
    /// <summary>Run, Ride, Swim, Walk, Hike or Row for a cardio exercise; null for any other.</summary>
    public string? Discipline { get; init; }
    public Guid? OwnerUserId { get; init; }
    /// <summary>The muscles it works, the one or two main ones first (<see cref="TargetMuscleData.IsMain"/>).</summary>
    public IReadOnlyList<TargetMuscleData> TargetMuscles { get; init; } = new List<TargetMuscleData>();
}

/// <summary>A muscle an exercise works; <paramref name="IsMain"/> for what it mainly works, false for a helper.</summary>
public sealed record TargetMuscleData(string Value, bool IsMain = false);
