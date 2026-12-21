using Bloom.Application.Contracts;

namespace Bloom.Infrastructure.WebApi.Controllers.Responses;

public record Exercise(
     Guid Id,
     string Name,
     string Description,
     string Type,
     bool IsCustom,
     IReadOnlyList<string> TargetMuscles,
     decimal? BodyweightShare,
     // The one or two of TargetMuscles it mainly works (listed first there); the others help.
     IReadOnlyList<string> MainMuscles,
     /// <summary>Run, Ride, Swim, Walk, Hike or Row for a cardio exercise; null for any other.</summary>
     string? Discipline
);

public static class ExerciseExtensions
{
    public static Exercise ToResponse(this ExerciseData data)
    {
        return new Exercise(
            data.Id,
            data.Name,
            data.Description,
            data.Type,
            data.OwnerUserId is not null,
            data.TargetMuscles.Select(mg => mg.Value).ToList(),
            data.BodyweightShare,
            data.TargetMuscles.Where(mg => mg.IsMain).Select(mg => mg.Value).ToList(),
            data.Discipline
        );
    }
}
