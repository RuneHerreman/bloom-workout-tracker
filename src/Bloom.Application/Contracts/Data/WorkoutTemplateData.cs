using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace Bloom.Application.Contracts;

public sealed record WorkoutTemplateData
{
    public Guid Id { get; init; }
    public Guid UserId { get; init; }
    public string Name { get; init; } = string.Empty;
    public List<TemplateExerciseData> TemplateExercises { get; init; } = [];
}

public sealed record TemplateExerciseData
{
    public Guid Id { get; init; }
    public Guid ExerciseId { get; init; }
    public int Order { get; init; }
    public string? Note { get; init; }
    public List<string> Gear { get; init; } = [];
    public ExerciseGroupData? Group { get; init; }
    /// <summary>Null = the user's default.</summary>
    public LoadStyle? LoadStyle { get; init; }
    /// <summary>Null = the user's default.</summary>
    public int? BackOffPercent { get; init; }
    public List<PlannedSetData> Sets { get; init; } = [];
}

/// <summary>Superset/circuit membership of an exercise: letter and 1-based position (A1, A2...).</summary>
public sealed record ExerciseGroupData
{
    public string Letter { get; init; } = string.Empty;
    public int Position { get; init; }
}

public sealed record PlannedSetData
{
    public Guid Id { get; init; }
    public ExerciseType Type { get; init; }
    public int Order { get; init; }
    public SetMarker? Marker { get; init; }
    public int? Reps { get; init; }
    public int? Rir { get; init; }
    public TimeSpan? Duration { get; init; }
    public PlannedDistanceData? Distance { get; init; }
    public CardioTargetData? Target { get; init; }
}

public sealed record CardioTargetData
{
    public CardioTargetKind Kind { get; init; }
    public int Value { get; init; }
}

public sealed record PlannedDistanceData
{
    public decimal Value { get; init; }
    public PlannedDistanceUnit Unit { get; init; }
}
