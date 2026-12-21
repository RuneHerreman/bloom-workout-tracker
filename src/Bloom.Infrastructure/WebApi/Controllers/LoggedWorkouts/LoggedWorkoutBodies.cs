using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts;
using Bloom.Application.LoggedWorkouts;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record LoggedExerciseBody(
    [Required]
    Guid ExerciseId,

    [Range(0, int.MaxValue)]
    int Order,

    [Required]
    [MinLength(1, ErrorMessage = "At least one set is required")]
    List<LoggedSetBody> Sets,

    string? GpxData = null,

    [MaxLength(2000)]
    string? Note = null,

    List<string>? Gear = null,

    WorkoutTemplates.ExerciseGroupBody? Group = null
);

public sealed record LoggedSetBody(
    [Required]
    [RegularExpression("^(Strength|Cardio|Plyometric)$", ErrorMessage = "Type must be Strength, Cardio, or Plyometric")]
    string Type,

    [Range(0, int.MaxValue)]
    int Order,

    TimeSpan? Duration,

    [Range(0.01, double.MaxValue, ErrorMessage = "Distance must be greater than 0")]
    decimal? Distance,

    [RegularExpression("^(Km|Miles)$", ErrorMessage = "DistanceUnit must be Km or Miles")]
    string? DistanceUnit,

    [Range(1, int.MaxValue, ErrorMessage = "Reps must be greater than 0")]
    int? Reps,

    /// <summary>On a bodyweight exercise: what was added to body weight, or (below 0) assisted. Refused below 0 on any other.</summary>
    [Range(-1000, 10000, ErrorMessage = "Weight must be between -1000 and 10000")]
    decimal? Weight,

    [RegularExpression("^(Kg|Lbs)$", ErrorMessage = "WeightUnit must be Kg or Lbs")]
    string? WeightUnit,

    [Range(0, 10, ErrorMessage = "RIR must be between 0 and 10")]
    int? Rir,

    [RegularExpression("^(?i)(W|WarmUp|D|DropSet|F|Failure|R|Recovery|C|CoolDown)$", ErrorMessage = "Marker must be W, WarmUp, D, DropSet, F, Failure, R, Recovery, C or CoolDown")]
    string? Marker = null
);

internal static class LoggedWorkoutBodyExtensions
{
    internal static LoggedExerciseInput ToInput(this LoggedExerciseBody body) =>
        new(
            body.ExerciseId,
            body.Order,
            body.Sets.Select(s => s.ToInput()).ToList(),
            body.GpxData,
            body.Note,
            body.Gear,
            body.Group is { } g ? new ExerciseGroupInput(g.Letter, g.Position) : null
        );

    internal static LoggedSetInput ToInput(this LoggedSetBody body) =>
        new(
            body.Type,
            body.Order,
            body.Duration,
            body.Distance,
            body.DistanceUnit,
            body.Reps,
            body.Weight,
            body.WeightUnit,
            body.Rir,
            body.Marker
        );
}
