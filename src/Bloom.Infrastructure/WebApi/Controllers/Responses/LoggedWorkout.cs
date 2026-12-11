using Bloom.Application.Contracts;

namespace Bloom.Infrastructure.WebApi.Controllers.Responses;

public record LoggedWorkout(
    Guid Id,
    Guid UserId,
    DateTime LoggedAt,
    string Name,
    string? Note,
    int? SessionRpe,
    IReadOnlyList<LoggedExercise> Exercises
);

public record LoggedExercise(
    Guid ExerciseId,
    int Order,
    string? GpxData,
    string? Note,
    IReadOnlyList<string> Gear,
    ExerciseGroup? Group,
    IReadOnlyList<LoggedSet> Sets
);

public record LoggedSet(
    string Type,
    int Order,
    TimeSpan? Duration,
    decimal? Distance,
    string? DistanceUnit,
    int? Reps,
    decimal? Weight,
    string? WeightUnit,
    int? Rir,
    string? Marker,
    decimal? LoadKg
);

public static class LoggedWorkoutExtensions
{
    public static LoggedWorkout ToResponse(this LoggedWorkoutData data) =>
        new(
            data.Id,
            data.UserId,
            data.LoggedAt,
            data.Name,
            data.Note,
            data.SessionRpe,
            data.LoggedExercises.Select(e => e.ToResponse()).ToList()
        );

    public static LoggedExercise ToResponse(this LoggedExerciseData data) =>
        new(
            data.ExerciseId,
            data.Order,
            data.GpxData,
            data.Note,
            data.Gear,
            data.Group?.ToResponse(),
            data.Sets.Select(s => s.ToResponse()).ToList()
        );

    public static LoggedSet ToResponse(this LoggedSetData data) =>
        new(
            data.Type.ToString(),
            data.Order,
            data.Duration,
            data.Distance?.Value,
            data.Distance?.Unit.ToString(),
            data.Reps,
            data.Weight?.Value,
            data.Weight?.Unit.ToString(),
            data.Rir,
            data.Marker?.ToString(),
            data.LoadKg
        );
}
