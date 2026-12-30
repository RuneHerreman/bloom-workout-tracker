using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace Bloom.Application.Contracts;

public sealed record LoggedWorkoutData
{
    public Guid Id { get; init; }
    public Guid UserId { get; init; }
    public DateTime LoggedAt { get; init; }
    public string Name { get; init; } = string.Empty;
    public string? Note { get; init; }
    public int? SessionRpe { get; init; }
    /// <summary>"source:activity-id" for a workout an activity source brought in; null for one logged in Bloom.</summary>
    public string? ExternalId { get; init; }
    /// <summary>The device recording linked to the workout (merged from the inbox), or null.</summary>
    public WorkoutActivityData? Activity { get; init; }
    public Guid? TemplateId { get; init; }
    public DateTime? StartedAt { get; init; }
    public DateTime? EndedAt { get; init; }
    public WorkoutKind Kind { get; init; }
    public List<LoggedExerciseData> LoggedExercises { get; init; } = [];
}

public sealed record WorkoutActivityData
{
    public string Source { get; init; } = string.Empty;
    public string ActivityId { get; init; } = string.Empty;
    public DateTime StartedAtUtc { get; init; }
    public int ElapsedSeconds { get; init; }
    public int? AvgHeartRate { get; init; }
    public int? Kcal { get; init; }
    public int[] PeakExerciseOrders { get; init; } = [];
    public int[] PeakSetOrders { get; init; } = [];
    public int[] PeakSeconds { get; init; } = [];
}

public sealed record LoggedExerciseData
{
    public Guid Id { get; init; }
    public Guid ExerciseId { get; init; }
    public int Order { get; init; }
    /// <summary>The GPS file; only filled when the query was asked for tracks.</summary>
    public string? GpxData { get; init; }
    /// <summary>Set when <see cref="GpxData"/> was left out: whether there is a file. Not stored.</summary>
    public bool? HasTrack { get; init; }
    public string? Note { get; init; }
    public List<string> Gear { get; init; } = [];
    public ExerciseGroupData? Group { get; init; }
    public List<LoggedSetData> Sets { get; init; } = [];
}

public sealed record LoggedSetData
{
    public Guid Id { get; init; }
    public ExerciseType Type { get; init; }
    public int Order { get; init; }
    public SetMarker? Marker { get; init; }
    public TimeSpan? Duration { get; init; }
    public DistanceData? Distance { get; init; }
    public int? Reps { get; init; }
    public WeightData? Weight { get; init; }
    /// <summary>Bodyweight exercises only: the share of body weight moved plus what was added or assisted. Not stored.</summary>
    public decimal? LoadKg { get; init; }
    /// <summary>What the set moved, in kg: what records, volume and estimates go by. Null without a weight.</summary>
    public decimal? TotalKg => LoadKg ?? Weight?.Kg;
    public int? Rir { get; init; }
}

public sealed record DistanceData
{
    public decimal Value { get; init; }
    public DistanceUnit Unit { get; init; }
}

public sealed record WeightData
{
    public decimal Value { get; init; }
    public WeightUnit Unit { get; init; }
    public decimal Kg => TotalLoad.Kg(Value, Unit, null, 0);
}
