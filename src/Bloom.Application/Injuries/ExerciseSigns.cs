using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Users;

namespace Bloom.Application.Injuries;

/// <summary>What an exercise says about the body areas it uses.</summary>
internal sealed record ExerciseSigns(Guid Id, bool IsCustom, IReadOnlyList<(string Name, bool IsMain)> Muscles, CardioDiscipline? Discipline)
{
    public bool ProbablyAffectedBy(InjuryArea area) => InjuryAreas.ProbablyAffects(area, Muscles, Discipline);

    /// <summary>The catalog and the user's own exercises.</summary>
    public static async Task<IReadOnlyList<ExerciseSigns>> Of(ISearchExerciseCatalogQuery query, UserId userId, CancellationToken ct) =>
    [
        .. (await query.Fetch(ExerciseDataFilters.ByProperty(null, null, null, userId.Value), ct)).Select(e => new ExerciseSigns(
            e.Id, e.OwnerUserId is not null, [.. e.TargetMuscles.Select(m => (m.Value, m.IsMain))],
            Enum.TryParse<CardioDiscipline>(e.Discipline, out var d) ? d : null)),
    ];
}
