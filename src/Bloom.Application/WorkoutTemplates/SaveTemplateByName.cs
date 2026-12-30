using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.WorkoutTemplates;

/// <param name="TemplateId">The template to change; null makes a new one.</param>
/// <param name="Exercises">Each with its planned sets (reps, or distance and time for cardio); the whole list replaces what was there.</param>
public sealed record SaveTemplateByNameInput(Guid? TemplateId, string Name, IReadOnlyList<NamedExerciseRequest> Exercises);

/// <param name="TemplateId">Null when a name was unclear, and then nothing was saved.</param>
public sealed record SaveTemplateByNameOutput(Guid? TemplateId, IReadOnlyList<string> Saved, IReadOnlyList<UnclearExerciseData> Unclear);

/// <summary>Creates or changes a workout template from exercise names (#287, #288). One unclear name saves nothing.</summary>
public class SaveTemplateByName(
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery exerciseQuery,
    ITrainingSetsQuery setsQuery,
    IUseCase<CreateWorkoutTemplateInput, CreateWorkoutTemplateOutput> create,
    IUseCase<UpdateWorkoutTemplateInput, UpdateWorkoutTemplateOutput> update
) : IUseCase<SaveTemplateByNameInput, SaveTemplateByNameOutput>
{
    public async Task<SaveTemplateByNameOutput> Execute(SaveTemplateByNameInput input, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(input.Name)) throw new BloomGeneralException("A template needs a name.");
        LogWorkoutByName.Check(new LogWorkoutByNameInput(input.Exercises, input.Name));

        var userId = currentUser.UserId.Value;
        var catalog = await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId, ct);
        var logged = (await setsQuery.Fetch(userId, WorkoutKinds.Workout, null, ct)).Select(s => s.ExerciseId).ToHashSet();

        var found = new List<(NamedExerciseRequest Asked, Contracts.ExerciseData Exercise)>();
        var unclear = new List<UnclearExerciseData>();
        foreach (var asked in input.Exercises)
        {
            var (match, candidates) = ExerciseNames.Find(asked.Exercise, catalog, logged);
            if (match is null) unclear.Add(new UnclearExerciseData(asked.Exercise, candidates));
            else found.Add((asked, match));
        }
        if (unclear.Count > 0) return new SaveTemplateByNameOutput(null, [], unclear);

        var exercises = found.Select((f, order) => new TemplateExerciseInput(
            f.Exercise.Id, order,
            [.. f.Asked.Sets.Select((s, i) => new PlannedSetInput(
                f.Exercise.Type, i, s.Reps, s.DurationSeconds is { } seconds ? TimeSpan.FromSeconds(seconds) : null,
                s.Distance, s.DistanceUnit, s.Rir, s.Marker))],
            f.Asked.Note, LoadStyle: f.Asked.LoadStyle, BackOffPercent: f.Asked.BackOffPercent)).ToList();

        var name = input.Name.Trim();
        Guid id = input.TemplateId is { } existing
            ? (await update.Execute(new UpdateWorkoutTemplateInput(existing, name, exercises), ct)).WorkoutTemplateId
            : (await create.Execute(new CreateWorkoutTemplateInput(name, exercises), ct)).WorkoutTemplateId;
        return new SaveTemplateByNameOutput(id, found.Select(f => f.Exercise.Name).ToList(), []);
    }
}
