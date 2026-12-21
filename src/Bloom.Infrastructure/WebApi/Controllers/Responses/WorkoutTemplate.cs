using Bloom.Application.Contracts;

namespace Bloom.Infrastructure.WebApi.Controllers.Responses;

public record WorkoutTemplate(
    Guid Id,
    Guid UserId,
    string Name,
    IReadOnlyList<TemplateExercise> Exercises
);

/// <summary>Superset/circuit membership: letter and 1-based position (A1, A2...).</summary>
public record ExerciseGroup(string Letter, int Position);

public record TemplateExercise(
    Guid ExerciseId,
    int Order,
    string? Note,
    IReadOnlyList<string> Gear,
    ExerciseGroup? Group,
    IReadOnlyList<PlannedSet> Sets,
    /// <summary>TopSetBackOff or SameRir; null = the user's default.</summary>
    string? LoadStyle = null,
    /// <summary>Null = the user's default.</summary>
    int? BackOffPercent = null
);

public record PlannedSet(
    string Type,
    int Order,
    int? Reps,
    TimeSpan? Duration,
    decimal? Distance,
    string? DistanceUnit,
    int? Rir,
    /// <summary>WarmUp, DropSet, Failure, Recovery or CoolDown; null = a working set.</summary>
    string? Marker = null,
    /// <summary>A cardio set's pace or heart-rate zone; null = no target.</summary>
    CardioTarget? Target = null
);

/// <param name="Kind">Pace or HeartRateZone.</param>
/// <param name="Value">Seconds per km (per 100 m for a swim), or the zone 1 to 5.</param>
public record CardioTarget(string Kind, int Value);

public static class WorkoutTemplateExtensions
{
    public static WorkoutTemplate ToResponse(this WorkoutTemplateData data) =>
        new(
            data.Id,
            data.UserId,
            data.Name,
            data.TemplateExercises.Select(e => e.ToResponse()).ToList()
        );

    public static TemplateExercise ToResponse(this TemplateExerciseData data) =>
        new(
            data.ExerciseId,
            data.Order,
            data.Note,
            data.Gear,
            data.Group?.ToResponse(),
            data.Sets.Select(s => s.ToResponse()).ToList(),
            data.LoadStyle?.ToString(),
            data.BackOffPercent
        );

    public static ExerciseGroup ToResponse(this ExerciseGroupData data) => new(data.Letter, data.Position);

    public static PlannedSet ToResponse(this PlannedSetData data) =>
        new(
            data.Type.ToString(),
            data.Order,
            data.Reps,
            data.Duration,
            data.Distance?.Value,
            data.Distance?.Unit.ToString(),
            data.Rir,
            data.Marker?.ToString(),
            data.Target is { } t ? new CardioTarget(t.Kind.ToString(), t.Value) : null
        );
}
