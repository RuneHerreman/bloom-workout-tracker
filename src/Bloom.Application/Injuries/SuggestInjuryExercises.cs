using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Injuries;

/// <param name="Area">An <see cref="InjuryArea"/>.</param>
public sealed record SuggestInjuryExercisesInput(string Area);

/// <param name="ExerciseIds">The user's exercises the area probably affects.</param>
public sealed record SuggestInjuryExercisesOutput(IReadOnlyList<Guid> ExerciseIds);

/// <summary>
/// The starting list for an injury (#396): of the exercises the user does (in a template, logged this past year, or their
/// own), those the area probably affects. The user has the last word.
/// </summary>
public class SuggestInjuryExercises(
    IUnitOfWork uow, ICurrentUser currentUser, ISearchExerciseCatalogQuery exercises, IFindWorkoutTemplatesQuery templates, ITrainingSetsQuery sets, TimeProvider time)
    : IUseCase<SuggestInjuryExercisesInput, SuggestInjuryExercisesOutput>
{
    private const int LookBackDays = 365;

    public async Task<SuggestInjuryExercisesOutput> Execute(SuggestInjuryExercisesInput input, CancellationToken ct = default)
    {
        var area = SaveInjury.Parse<InjuryArea>(input.Area) ?? throw new InvalidInjuryException("Pick a body area.");
        var user = await uow.UserWithSickDays(currentUser);
        var used = (await templates.Fetch(WorkoutTemplateDataFilters.ByProperty(user.Id.Value, null), ct)).SelectMany(t => t.TemplateExercises).Select(e => e.ExerciseId)
            .Concat((await sets.Fetch(user.Id.Value, WorkoutKinds.Workout, time.GetUtcNow().UtcDateTime.AddDays(-LookBackDays), ct)).Select(s => s.ExerciseId))
            .ToHashSet();
        return new SuggestInjuryExercisesOutput(
            [.. (await ExerciseSigns.Of(exercises, user.Id, ct)).Where(e => (e.IsCustom || used.Contains(e.Id)) && e.ProbablyAffectedBy(area)).Select(e => e.Id)]);
    }
}
