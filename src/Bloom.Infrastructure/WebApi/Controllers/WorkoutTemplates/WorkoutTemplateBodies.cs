using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts;
using Bloom.Application.WorkoutTemplates;

namespace Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;

/// <summary>Superset/circuit membership: group letter (A-Z) and 1-based position inside it (A1, A2...).</summary>
public sealed record ExerciseGroupBody(
    [Required]
    [RegularExpression("^[A-Za-z]$", ErrorMessage = "Group letter must be a single letter A-Z")]
    string Letter,

    [Range(1, 26)]
    int Position
);

public sealed record TemplateExerciseBody(
    [Required]
    Guid ExerciseId,

    [Range(0, int.MaxValue)]
    int Order,

    [Required]
    [MinLength(1, ErrorMessage = "At least one set is required")]
    List<PlannedSetBody> Sets,

    [MaxLength(2000)]
    string? Note = null,

    List<string>? Gear = null,

    ExerciseGroupBody? Group = null,

    [RegularExpression("^(TopSetBackOff|SameRir)$", ErrorMessage = "LoadStyle must be TopSetBackOff or SameRir")]
    string? LoadStyle = null,

    [Range(0, 40)]
    int? BackOffPercent = null
);

public sealed record PlannedSetBody(
    [Required]
    [RegularExpression("^(Strength|Cardio|Plyometric)$", ErrorMessage = "Type must be Strength, Cardio, or Plyometric")]
    string Type,

    [Range(0, int.MaxValue)]
    int Order,

    [Range(1, int.MaxValue, ErrorMessage = "Reps must be greater than 0")]
    int? Reps,

    TimeSpan? Duration,

    [Range(0.01, double.MaxValue, ErrorMessage = "Distance must be greater than 0")]
    decimal? Distance,

    [RegularExpression("^(Km|Miles)$", ErrorMessage = "DistanceUnit must be Km or Miles")]
    string? DistanceUnit,

    [Range(0, 10)]
    int? Rir = null,

    [RegularExpression("^(?i)(W|WarmUp|D|DropSet|F|Failure|R|Recovery|C|CoolDown)$", ErrorMessage = "Marker must be W, WarmUp, D, DropSet, F, Failure, R, Recovery, C or CoolDown")]
    string? Marker = null,
    CardioTargetBody? Target = null
);

public sealed record CardioTargetBody(
    [Required]
    [RegularExpression("^(Pace|HeartRateZone)$", ErrorMessage = "Kind must be Pace or HeartRateZone")]
    string Kind,

    [Range(1, 3600)]
    int Value
);

internal static class WorkoutTemplateBodyExtensions
{
    internal static TemplateExerciseInput ToInput(this TemplateExerciseBody body) =>
        new(
            body.ExerciseId,
            body.Order,
            body.Sets.Select(s => s.ToInput()).ToList(),
            body.Note,
            body.Gear,
            body.Group is { } g ? new ExerciseGroupInput(g.Letter, g.Position) : null,
            body.LoadStyle,
            body.BackOffPercent
        );

    internal static PlannedSetInput ToInput(this PlannedSetBody body) =>
        new(
            body.Type,
            body.Order,
            body.Reps,
            body.Duration,
            body.Distance,
            body.DistanceUnit,
            body.Rir,
            body.Marker,
            body.Target is { } t ? new CardioTargetInput(t.Kind, t.Value) : null
        );
}
