using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.LoggedWorkouts;

/// <param name="WorkoutId">The workout to add to; the user's latest workout of <paramref name="Today"/> when left out, a new one when there is none.</param>
/// <param name="Today">The user's date, to find the workout of the day.</param>
public sealed record AddSetsToWorkoutInput(
    IReadOnlyList<NamedExerciseRequest> Exercises, DateOnly Today, Guid? WorkoutId = null, string? Name = null);

/// <param name="WorkoutId">Null when a name was unclear, and then nothing was logged.</param>
/// <param name="Created">True when there was no workout of the day and a new one was started.</param>
/// <param name="SetsInWorkout">All sets the workout has now.</param>
public sealed record AddSetsToWorkoutOutput(
    Guid? WorkoutId, bool Created, IReadOnlyList<string> Logged, IReadOnlyList<UnclearExerciseData> Unclear, int SetsInWorkout);

/// <summary>
/// Logs sets a few at a time (#287): onto the given workout, or onto today's, which is started when there is none yet.
/// Every name is resolved first; one unclear name logs nothing.
/// </summary>
public class AddSetsToWorkout(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery exerciseQuery,
    ITrainingSetsQuery setsQuery,
    IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput> todays,
    IUseCase<LogWorkoutByNameInput, LogWorkoutByNameOutput> create,
    ILogger<AddSetsToWorkout> logger
) : IUseCase<AddSetsToWorkoutInput, AddSetsToWorkoutOutput>
{
    public async Task<AddSetsToWorkoutOutput> Execute(AddSetsToWorkoutInput input, CancellationToken ct = default)
    {
        LogWorkoutByName.Check(new LogWorkoutByNameInput(input.Exercises, input.Name));

        var workoutId = input.WorkoutId
            ?? (await todays.Execute(new ListWorkoutSummariesInput(input.Today, input.Today, null, 1), ct)).Workouts.FirstOrDefault()?.Id;

        if (workoutId is null)
        {
            var started = await create.Execute(new LogWorkoutByNameInput(input.Exercises, input.Name), ct);
            return new AddSetsToWorkoutOutput(
                started.WorkoutId, started.WorkoutId is not null, started.Logged, started.Unclear,
                started.WorkoutId is null ? 0 : input.Exercises.Sum(e => e.Sets.Count));
        }

        var userId = currentUser.UserId;
        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var log = await repo.ById(EntityId.New<LoggedWorkoutId>(workoutId.Value));
        if (!log.HasValue)
            throw new LoggedWorkoutNotFoundException($"LoggedWorkout not found | Id: {workoutId}");
        if (log.Value.UserId != userId)
            throw new LoggedWorkoutAccessDeniedException($"User {userId} does not own LoggedWorkout {workoutId}");

        var catalog = await exerciseQuery.Fetch(e => e.OwnerUserId == null || e.OwnerUserId == userId.Value, ct);
        var logged = (await setsQuery.Fetch(userId.Value, null, ct)).Select(s => s.ExerciseId).ToHashSet();

        var found = new List<(NamedExerciseRequest Asked, ExerciseData Exercise)>();
        var unclear = new List<UnclearExerciseData>();
        foreach (var asked in input.Exercises)
        {
            var (match, candidates) = Exercises.ExerciseNames.Find(asked.Exercise, catalog, logged);
            if (match is null) unclear.Add(new UnclearExerciseData(asked.Exercise, candidates));
            else found.Add((asked, match));
        }
        if (unclear.Count > 0) return new AddSetsToWorkoutOutput(null, false, [], unclear, 0);

        // The same exercise twice in one call is one run of sets: it goes on the end together.
        var inputs = found.GroupBy(f => f.Exercise.Id).Select(g => (Exercise: g.First().Exercise, Sets: g.SelectMany(f => f.Asked.Sets).ToList(), Note: g.First().Asked.Note)).ToList();
        var builder = await LoggedExerciseBuilder.Load(uow, userId, inputs.Select(i => i.Exercise.Id), ct: ct);

        var next = log.Value.ExerciseCount;
        foreach (var (exercise, sets, note) in inputs)
        {
            var from = log.Value.SetCount(EntityId.New<Bloom.Domain.Exercises.ExerciseId>(exercise.Id));
            var built = builder.Build(
                [new LoggedExerciseInput(exercise.Id, next, sets.Select((s, i) => LogWorkoutByName.ToSet(exercise, s, from + i)).ToList(), Note: note)],
                log.Value.LoggedAt).Single();
            log.Value.AddSets(built);
            if (from == 0) next++;
        }

        await repo.Save(log.Value);
        await uow.Do(ct);
        logger.LogInformation("Sets added to LoggedWorkout | Id: {Id} - User: {UserId}", workoutId, userId);

        return new AddSetsToWorkoutOutput(workoutId, false, found.Select(f => f.Exercise.Name).Distinct().ToList(), [],
            log.Value.LoggedExercises.Sum(e => e.Sets.Count));
    }
}
