using Bloom.Application.Contracts;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace Bloom.Application.WorkoutTemplates;

public sealed record TemplateExerciseInput(
    Guid ExerciseId,
    int Order,
    List<PlannedSetInput> Sets,
    string? Note = null,
    List<string>? Gear = null,
    ExerciseGroupInput? Group = null,
    string? LoadStyle = null,
    int? BackOffPercent = null
);

public sealed record PlannedSetInput(
    string Type,
    int Order,
    int? Reps,
    TimeSpan? Duration,
    decimal? Distance,
    string? DistanceUnit,
    int? Rir = null,
    string? Marker = null,
    CardioTargetInput? Target = null
);

/// <param name="Kind">Pace or HeartRateZone.</param>
/// <param name="Value">Seconds per km (per 100 m for a swim), or the zone 1 to 5.</param>
public sealed record CardioTargetInput(string Kind, int Value);

internal static class TemplateExerciseInputExtensions
{
    internal static TemplateExercise ToTemplateExercise(this TemplateExerciseInput input)
    {
        var sets = input.Sets.Select(s => s.ToPlannedSet()).ToList();
        return TemplateExercise.Create(
            EntityId.New<ExerciseId>(input.ExerciseId),
            input.Order,
            sets,
            note: input.Note,
            gear: input.Gear,
            group: input.Group?.ToDomain(),
            loadStyle: input.LoadStyle is { } style ? Enum.Parse<LoadStyle>(style, ignoreCase: true) : null,
            backOffPercent: input.BackOffPercent
        );
    }

    internal static PlannedSet ToPlannedSet(this PlannedSetInput input)
    {
        var type = Enum.Parse<ExerciseType>(input.Type, ignoreCase: true);
        var marker = LoggedWorkouts.LoggedExerciseInputExtensions.ParseMarker(input.Marker);

        return type switch
        {
            ExerciseType.Cardio => PlannedSet.CreateCardio(
                input.Order,
                input.Duration ?? throw new ArgumentException("Duration required for Cardio set"),
                input.Distance ?? throw new ArgumentException("Distance required for Cardio set"),
                Enum.Parse<PlannedDistanceUnit>(input.DistanceUnit ?? throw new ArgumentException("DistanceUnit required for Cardio set"), ignoreCase: true),
                marker,
                input.Target is { } t ? CardioTarget.Create(Enum.Parse<CardioTargetKind>(t.Kind, ignoreCase: true), t.Value) : null
            ),
            ExerciseType.Strength or ExerciseType.Plyometric => PlannedSet.CreateStrengthLike(
                type,
                input.Order,
                input.Reps ?? throw new ArgumentException("Reps required for Strength/Plyometric set"),
                input.Rir,
                marker
            ),
            _ => throw new ArgumentOutOfRangeException(nameof(input), input.Type, "Unsupported exercise type")
        };
    }
}
