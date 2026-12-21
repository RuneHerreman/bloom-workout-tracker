using Bloom.Application.Contracts;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;

namespace Bloom.Application.LoggedWorkouts;

public sealed record LoggedExerciseInput(
    Guid ExerciseId,
    int Order,
    List<LoggedSetInput> Sets,
    string? GpxData = null,
    string? Note = null,
    List<string>? Gear = null,
    ExerciseGroupInput? Group = null
);

public sealed record LoggedSetInput(
    string Type,
    int Order,
    TimeSpan? Duration,
    decimal? Distance,
    string? DistanceUnit,
    int? Reps,
    decimal? Weight,
    string? WeightUnit,
    int? Rir,
    string? Marker = null
);

public static class LoggedExerciseInputExtensions
{
    public static LoggedExercise ToLoggedExercise(this LoggedExerciseInput input, bool bodyweight = false)
    {
        var sets = input.Sets.Select(s => s.ToLoggedSet(bodyweight)).ToList();
        return LoggedExercise.Create(
            EntityId.New<ExerciseId>(input.ExerciseId),
            input.Order,
            sets,
            input.GpxData,
            input.Note,
            input.Gear,
            input.Group?.ToDomain()
        );
    }

    /// <summary>A set without a weight is 0 kg (bodyweight, or nothing added); without a unit it is kg.</summary>
    public static LoggedSet ToLoggedSet(this LoggedSetInput input, bool bodyweight = false)
    {
        var type = Enum.Parse<ExerciseType>(input.Type, ignoreCase: true);
        var marker = ParseMarker(input.Marker);

        return type switch
        {
            // Duration and distance are optional; the unit defaults to Km when a distance has none.
            ExerciseType.Cardio => LoggedSet.CreateCardio(
                input.Order,
                input.Duration,
                input.Distance,
                string.IsNullOrWhiteSpace(input.DistanceUnit) ? null : Enum.Parse<DistanceUnit>(input.DistanceUnit, ignoreCase: true),
                marker
            ),
            ExerciseType.Strength => LoggedSet.CreateStrength(
                input.Order,
                input.Reps ?? throw new ArgumentException("Reps required for Strength set"),
                input.Weight ?? 0,
                Enum.Parse<WeightUnit>(input.WeightUnit ?? nameof(WeightUnit.Kg), ignoreCase: true),
                input.Rir,
                marker,
                bodyweight
            ),
            ExerciseType.Plyometric => LoggedSet.CreatePlyometric(
                input.Order,
                input.Reps ?? throw new ArgumentException("Reps required for Plyometric set"),
                input.Weight ?? 0,
                Enum.Parse<WeightUnit>(input.WeightUnit ?? nameof(WeightUnit.Kg), ignoreCase: true),
                input.Rir,
                marker,
                bodyweight
            ),
            _ => throw new ArgumentOutOfRangeException(nameof(input), input.Type, "Unsupported exercise type")
        };
    }

    public static SetMarker? ParseMarker(string? marker) =>
        marker?.Trim() switch
        {
            null or "" => null,
            var m when m.Equals("W", StringComparison.OrdinalIgnoreCase) => SetMarker.WarmUp,
            var m when m.Equals("D", StringComparison.OrdinalIgnoreCase) => SetMarker.DropSet,
            var m when m.Equals("F", StringComparison.OrdinalIgnoreCase) => SetMarker.Failure,
            var m when m.Equals("R", StringComparison.OrdinalIgnoreCase) => SetMarker.Recovery,
            var m when m.Equals("C", StringComparison.OrdinalIgnoreCase) => SetMarker.CoolDown,
            var m => Enum.Parse<SetMarker>(m, ignoreCase: true)
        };
}
